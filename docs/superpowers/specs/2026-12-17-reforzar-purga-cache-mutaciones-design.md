# Reforzar la purga del cache del Service Worker tras mutaciones

**Fecha:** 2026-12-17
**Estado:** Aprobado (brainstorming)

## Problema

El service worker (`public/sw.js`) sirve las páginas protegidas con
*stale-while-revalidate* sobre `HTML_CACHE`: devuelve la versión cacheada al
instante y revalida en background. Para que una página no muestre datos viejos
tras una mutación, la app depende de una cadena de purga:

```
mutación OK → window.dispatchEvent(QUEUE_SYNCED_EVENT)
            → SyncRefresh: postMessage({type:"purge-html-cache"}) al SW
            → router.refresh() (vuelve a pedir el RSC fresco)
```

Tres emisores del evento: `runOrEnqueue()` y `mutate()` (en
`src/lib/offline-client.ts`) y el worker de la cola al sincronizar.

El problema: si una server action **lanza** en vez de devolver, `mutate()`
nunca llega a emitir el evento (el `dispatchEvent` está después del `await`),
y el `HTML_CACHE` queda stale. Esto ya causó el bug de borrado de OLP
(PR #6): `deleteBehaviorMethod` hacía `redirect()`, lanzaba `NEXT_REDIRECT`,
la cadena de purga se cortaba y la lista seguía mostrando el ítem borrado.

La auditoría encontró que ese mismo patrón sigue vivo en dos lugares más.

## Hallazgos

| # | Lugar | Problema | Síntoma |
|---|-------|----------|---------|
| 1 | `deleteStudent` (`src/server/students.ts:92`) | `redirect("/students")` tras el soft-delete → `mutate()` no emite el evento | La lista `/students` stale sigue mostrando al estudiante borrado |
| 2 | `deleteSession` (`src/server/sessions.ts:115`) | `redirect(/students/[id])` tras el soft-delete → ídem | El perfil del estudiante stale sigue mostrando la sesión borrada |
| 3 | `mutate()` (`src/lib/offline-client.ts:342`) | Debilidad estructural: si la action lanza, el `dispatchEvent` nunca corre | Cualquier futura action con `redirect()`/throw repite el bug |
| 4 | — | No hay test que falle si una action mutante usa `redirect()` | "Los tests no lo atraparon" |

Nota: a diferencia de OLP, los botones de (1) y (2) **no** usan try/catch, así
que no muestran un toast de error falso; la fuga de cache stale sí ocurre igual.

Fuera de alcance (decisión del usuario): los flujos pre-app
`accept-button.tsx` y `organization-form.tsx` llaman actions directo sin purgar,
pero son one-time, están fuera del layout `(app)` y `SyncRefresh` no está
montado ahí. Riesgo bajo; se dejan como están.

## Diseño

Defensa en profundidad en tres niveles.

### Nivel 1 — Eliminar `redirect()` de las actions mutantes

Espejar el patrón ya establecido en `deleteBehaviorMethod` (PR #6): la action
hace el soft-delete, revalida, y **devuelve** en vez de redirigir. Como estos
dos deletes navegan a otra página, la action devuelve el destino.

**Contrato nuevo (ambas actions):**

```ts
Promise<{ ok: true; redirectTo: string } | { ok: false; error: string }>
```

- `deleteStudent(id)`: idempotente (`if (!existing) return { ok: true, redirectTo: "/students" }`);
  soft-delete; `revalidatePath("/students")` + `revalidatePath("/dashboard")`;
  `return { ok: true, redirectTo: "/students" }`. Sin `redirect()`.
- `deleteSession(id)`: idempotente; soft-delete; los tres `revalidatePath`
  existentes; `return { ok: true, redirectTo: \`/students/${existing.studentId}\` }`.
  Sin `redirect()`. (El `studentId` sale de `existing`, por eso el destino lo
  arma el server.)

**Botones cliente** (`students/[id]/delete-button.tsx`,
`sessions/[id]/delete-button.tsx`): leer el resultado de `mutate()` y navegar.

```ts
const result = await mutate(() => deleteStudent(id));
if (!result.ok) { toast.error(result.error ?? "No se pudo eliminar"); return; }
router.push(result.redirectTo);
```

`mutate()` emite el evento al recibir `{ok:true}` → se purga el `HTML_CACHE`
**antes** de que `router.push` navegue, así el destino se pide fresco. Añadir
`useRouter` a ambos botones (hoy no lo usan).

### Nivel 2 — Endurecer `mutate()` contra throws

Hacer que `mutate()` purgue el cache aunque la action lance, para cerrar la
*clase* de bug (futuras actions con `redirect()` u otros throws). Envolver el
`await` en try/catch: en el catch, emitir el evento de purga y re-lanzar, para
que el caller siga viendo el error.

```ts
export async function mutate<T>(action: Promise<T> | (() => Promise<T>)): Promise<T> {
  try {
    const result = await (typeof action === "function" ? action() : action);
    const indicatesFailure =
      result != null && typeof result === "object" && "ok" in result &&
      (result as { ok: boolean }).ok === false;
    if (!indicatesFailure) emitSynced();
    return result;
  } catch (err) {
    // La action lanzó (p.ej. redirect() → NEXT_REDIRECT, o error inesperado).
    // Purgamos igual para que el SW no sirva HTML stale tras la mutación, y
    // re-lanzamos para que el caller maneje el error/redirect.
    emitSynced();
    throw err;
  }
}
```

Donde `emitSynced()` factoriza el bloque existente
`if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(QUEUE_SYNCED_EVENT, …))`.
Un refresh redundante ante un error genuino es inocuo (solo refetchea).

Actualizar el comentario de `mutate()` (líneas ~347-348) que menciona
"o hacen redirect (deleteStudent, etc.)": ya no aplica tras el Nivel 1.

### Nivel 3 — Test guardrail anti-`redirect()` en actions mutantes

Nuevo test (`tests/no-redirect-in-mutations.test.ts`) que escanea
`src/server/*.ts` y falla si una **función mutante** (que contiene una
escritura Prisma: `db.<model>.(create|update|delete|upsert|createMany|updateMany|deleteMany)(`)
también llama `redirect(`.

- Strippear comentarios antes de matchear, para no falsar sobre el comentario
  `// Sin redirect()...` de `behaviors.ts`.
- Detección por función: ubicar cada `export async function NAME(` y escanear
  su cuerpo (hasta el cierre de llaves de la función).
- Opt-out explícito: una función puede incluir el comentario
  `// sw-cache-safe: redirect intencional` si alguna vez un redirect fuera
  legítimo tras una escritura; el test lo saltea.
- Estado esperado tras Nivel 1: cero coincidencias (verde). El test queda como
  red de seguridad para el futuro.

## Testing

- **Unit (Nivel 1):** en el estilo de `tests/behaviors-update.test.ts`, mockear
  `db` y `requireOrganization`; afirmar que `deleteStudent`/`deleteSession`
  devuelven `{ ok: true, redirectTo }`, que son idempotentes (ítem inexistente →
  `{ ok: true }`) y que **no lanzan** `NEXT_REDIRECT`.
- **Unit (Nivel 2):** test de `mutate()` que, con una action que lanza, afirme
  que (a) se despacha `QUEUE_SYNCED_EVENT` y (b) el throw se propaga. Y que con
  `{ok:false}` NO se despacha.
- **Guardrail (Nivel 3):** el propio test escaneando el árbol real debe pasar
  verde tras el Nivel 1.
- **Verificación manual (Playwright):** borrar un estudiante y una sesión, y
  confirmar que tras navegar al destino el ítem borrado no reaparece ni al
  recargar (que era el síntoma de cache stale).

## Impacto en rendimiento

Ninguno sobre la navegación normal. El único cambio de comportamiento es que la
página recién mutada se pide fresca una vez (en vez de servirse stale al
instante) — que es justo lo deseado tras una mutación, y lo que el SWR ya hacía
en background. El resto de la navegación sigue sirviéndose desde cache. El
`postMessage` de purga y el test guardrail (solo CI) no afectan runtime.

## No incluye (YAGNI)

- Flujos pre-app (`accept-button`, `organization-form`).
- Cambios al auto-update del SW (`skipWaiting`/`clients.claim` ya existen y
  funcionan desde el 16-nov).
- Refactors no relacionados del offline-queue.
