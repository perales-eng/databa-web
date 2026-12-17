# Reforzar la purga del cache del SW tras mutaciones — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cada mutación purgue de forma confiable el `HTML_CACHE` del service worker, eliminando `redirect()` de las actions mutantes, endureciendo `mutate()` contra throws y agregando un guardrail que lo prevenga a futuro.

**Architecture:** Nivel 1 — `deleteStudent`/`deleteSession` devuelven `{ok,redirectTo}` en vez de `redirect()`; los botones navegan client-side, así `mutate()` emite `QUEUE_SYNCED_EVENT` → `SyncRefresh` purga el cache antes de navegar. Nivel 2 — `mutate()` emite el evento aunque la action lance (try/catch que re-lanza). Nivel 3 — test que escanea `src/server/*.ts` y falla si una función con escritura Prisma llama `redirect()`.

**Tech Stack:** Next.js (app router, server actions), TypeScript, Vitest (jsdom + node), Prisma, Dexie (IndexedDB).

**Spec:** `docs/superpowers/specs/2026-12-17-reforzar-purga-cache-mutaciones-design.md`

---

## File Structure

- `src/server/students.ts` — Modify: `deleteStudent` deja de usar `redirect()`, devuelve `{ok,redirectTo}`; quitar import `redirect`.
- `src/server/sessions.ts` — Modify: `deleteSession` ídem.
- `src/app/(app)/students/[id]/delete-button.tsx` — Modify: leer resultado y `router.push`.
- `src/app/(app)/sessions/[id]/delete-button.tsx` — Modify: ídem.
- `src/lib/offline-client.ts` — Modify: factorizar `emitSynced()`, endurecer `mutate()` con try/catch, usar `emitSynced()` en `runOrEnqueue`; actualizar comentario desactualizado.
- `tests/students-actions.test.ts` — Create: unit de `deleteStudent`.
- `tests/sessions-actions.test.ts` — Create: unit de `deleteSession`.
- `tests/mutate.test.ts` — Create: unit de `mutate()` (emite en throw / {ok:true}, no emite en {ok:false}).
- `tests/no-redirect-in-mutations.test.ts` — Create: guardrail.

---

### Task 1: `deleteStudent` devuelve `{ok, redirectTo}` sin `redirect()`

**Files:**
- Create: `tests/students-actions.test.ts`
- Modify: `src/server/students.ts` (función `deleteStudent`, ~líneas 80-95; import en línea 4)

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/students-actions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: { student: { findFirst: vi.fn(), update: vi.fn() } },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth-helpers", () => ({
  requireOrganization: vi.fn(async () => ({
    user: { id: "user-1", email: "u@example.com", name: "U", memberships: [] },
    organization: { id: "org-1", name: "Org", slug: "org" },
    role: "OWNER",
  })),
}));

import { deleteStudent } from "@/server/students";

beforeEach(() => vi.clearAllMocks());

describe("deleteStudent", () => {
  it("soft-deletea y devuelve {ok, redirectTo} sin lanzar", async () => {
    mockDb.student.findFirst.mockResolvedValueOnce({ id: "s-1", organizationId: "org-1", deletedAt: null });
    mockDb.student.update.mockResolvedValueOnce({ id: "s-1" });

    const result = await deleteStudent("s-1");

    expect(result).toEqual({ ok: true, redirectTo: "/students" });
    expect(mockDb.student.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "s-1" }, data: expect.objectContaining({ deletedAt: expect.any(Date) }) }),
    );
  });

  it("es idempotente: si el estudiante no existe devuelve {ok:true}", async () => {
    mockDb.student.findFirst.mockResolvedValueOnce(null);
    const result = await deleteStudent("s-404");
    expect(result).toEqual({ ok: true, redirectTo: "/students" });
    expect(mockDb.student.update).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/students-actions.test.ts`
Expected: FAIL — `deleteStudent` hoy devuelve `undefined` / hace `redirect()`, no `{ ok: true, redirectTo }`.

- [ ] **Step 3: Implementar el cambio mínimo**

En `src/server/students.ts`, quitar el import de `redirect` (línea 4: `import { redirect } from "next/navigation";`) y reemplazar la función `deleteStudent` por:

```ts
export async function deleteStudent(
  id: string,
): Promise<{ ok: true; redirectTo: string } | { ok: false; error: string }> {
  const { organization } = await requireOrganization();
  const existing = await db.student.findFirst({
    where: { id, organizationId: organization.id, deletedAt: null },
  });
  // Idempotente: si ya no está, no es un error.
  if (!existing) return { ok: true, redirectTo: "/students" };

  await db.student.update({
    where: { id },
    data: { deletedAt: new Date() },
  });

  // Sin redirect(): el cliente navega con router.push y mutate() purga el
  // cache del service worker al recibir {ok:true}.
  revalidatePath("/students");
  revalidatePath("/dashboard");
  return { ok: true, redirectTo: "/students" };
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npx vitest run tests/students-actions.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add tests/students-actions.test.ts src/server/students.ts
git commit -m "fix(students): deleteStudent devuelve {ok,redirectTo} sin redirect() (purga SW confiable)"
```

---

### Task 2: `deleteSession` devuelve `{ok, redirectTo}` sin `redirect()`

**Files:**
- Create: `tests/sessions-actions.test.ts`
- Modify: `src/server/sessions.ts` (función `deleteSession`, ~líneas 100-118; import en línea 4)

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/sessions-actions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: { therapySession: { findFirst: vi.fn(), update: vi.fn() } },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth-helpers", () => ({
  requireOrganization: vi.fn(async () => ({
    user: { id: "user-1", email: "u@example.com", name: "U", memberships: [] },
    organization: { id: "org-1", name: "Org", slug: "org" },
    role: "OWNER",
  })),
}));

import { deleteSession } from "@/server/sessions";

beforeEach(() => vi.clearAllMocks());

describe("deleteSession", () => {
  it("soft-deletea y devuelve {ok, redirectTo} al perfil del estudiante", async () => {
    mockDb.therapySession.findFirst.mockResolvedValueOnce({
      id: "ses-1", organizationId: "org-1", studentId: "stu-9", deletedAt: null,
    });
    mockDb.therapySession.update.mockResolvedValueOnce({ id: "ses-1" });

    const result = await deleteSession("ses-1");

    expect(result).toEqual({ ok: true, redirectTo: "/students/stu-9" });
    expect(mockDb.therapySession.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "ses-1" }, data: expect.objectContaining({ deletedAt: expect.any(Date) }) }),
    );
  });

  it("es idempotente: si la sesión no existe devuelve {ok:true}", async () => {
    mockDb.therapySession.findFirst.mockResolvedValueOnce(null);
    const result = await deleteSession("ses-404");
    expect(result).toEqual({ ok: true, redirectTo: "/students" });
    expect(mockDb.therapySession.update).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/sessions-actions.test.ts`
Expected: FAIL — `deleteSession` hoy hace `redirect()` y no devuelve `{ok,redirectTo}`.

- [ ] **Step 3: Implementar el cambio mínimo**

En `src/server/sessions.ts`, quitar el import de `redirect` (línea 4: `import { redirect } from "next/navigation";`) y reemplazar la función `deleteSession` por:

```ts
export async function deleteSession(
  id: string,
): Promise<{ ok: true; redirectTo: string } | { ok: false; error: string }> {
  const { organization } = await requireOrganization();
  const existing = await db.therapySession.findFirst({
    where: { id, organizationId: organization.id, deletedAt: null },
  });
  // Idempotente: si ya no está, no es un error. Sin studentId usamos la lista.
  if (!existing) return { ok: true, redirectTo: "/students" };

  await db.therapySession.update({
    where: { id },
    data: { deletedAt: new Date() },
  });

  // Sin redirect(): el cliente navega con router.push y mutate() purga el
  // cache del service worker al recibir {ok:true}.
  revalidatePath("/calendar");
  revalidatePath(`/students/${existing.studentId}`);
  revalidatePath("/dashboard");
  return { ok: true, redirectTo: `/students/${existing.studentId}` };
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npx vitest run tests/sessions-actions.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add tests/sessions-actions.test.ts src/server/sessions.ts
git commit -m "fix(sessions): deleteSession devuelve {ok,redirectTo} sin redirect() (purga SW confiable)"
```

---

### Task 3: Botones de borrado navegan client-side con el resultado

**Files:**
- Modify: `src/app/(app)/students/[id]/delete-button.tsx` (archivo completo, 26 líneas)
- Modify: `src/app/(app)/sessions/[id]/delete-button.tsx` (archivo completo, 24 líneas)

No lleva test unitario propio (son componentes de UI finos); se cubren en la verificación manual de Task 6. El typecheck valida el nuevo contrato.

- [ ] **Step 1: Reescribir el botón de estudiante**

Reemplazar todo `src/app/(app)/students/[id]/delete-button.tsx` por:

```tsx
"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteStudent } from "@/server/students";
import { mutate } from "@/lib/offline-client";

export function DeleteStudentButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  function onClick() {
    if (!confirm(`¿Eliminar al estudiante "${name}"? Esta acción puede deshacerse desde la base de datos.`)) {
      return;
    }
    startTransition(async () => {
      const result = await mutate(() => deleteStudent(id));
      if (!result.ok) {
        toast.error(result.error ?? "No se pudo eliminar al estudiante");
        return;
      }
      // mutate() ya emitió el evento → SyncRefresh purgó el HTML_CACHE del SW,
      // así que el destino se pide fresco (sin el estudiante borrado).
      router.push(result.redirectTo);
    });
  }

  return (
    <Button variant="outline" onClick={onClick} disabled={pending}>
      <Trash2 className="h-4 w-4" /> {pending ? "Eliminando…" : "Eliminar"}
    </Button>
  );
}
```

- [ ] **Step 2: Reescribir el botón de sesión**

Reemplazar todo `src/app/(app)/sessions/[id]/delete-button.tsx` por:

```tsx
"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteSession } from "@/server/sessions";
import { mutate } from "@/lib/offline-client";

export function DeleteSessionButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  function onClick() {
    if (!confirm(`¿Eliminar la sesión "${title}"?`)) return;
    startTransition(async () => {
      const result = await mutate(() => deleteSession(id));
      if (!result.ok) {
        toast.error(result.error ?? "No se pudo eliminar la sesión");
        return;
      }
      router.push(result.redirectTo);
    });
  }

  return (
    <Button variant="outline" onClick={onClick} disabled={pending}>
      <Trash2 className="h-4 w-4" /> {pending ? "Eliminando…" : "Eliminar"}
    </Button>
  );
}
```

- [ ] **Step 3: Typecheck**

Run: `npm run typecheck`
Expected: sin errores. (El narrowing `result.ok` expone `result.redirectTo` en la rama `true`.)

- [ ] **Step 4: Commit**

```bash
git add "src/app/(app)/students/[id]/delete-button.tsx" "src/app/(app)/sessions/[id]/delete-button.tsx"
git commit -m "fix(ui): botones de borrado navegan con router.push tras mutate() (en vez de redirect server-side)"
```

---

### Task 4: Endurecer `mutate()` para que purgue aunque la action lance

**Files:**
- Create: `tests/mutate.test.ts`
- Modify: `src/lib/offline-client.ts` (función `mutate`, ~líneas 342-358; bloque de dispatch en `runOrEnqueue`, ~líneas 90-92)

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/mutate.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

// Evitar que offline-client cargue los handlers reales (tocan next-auth/server).
vi.mock("@/lib/offline-handlers", () => ({ handlers: {} }));

import { mutate, QUEUE_SYNCED_EVENT } from "@/lib/offline-client";

function emitted(spy: ReturnType<typeof vi.spyOn>): boolean {
  return spy.mock.calls.some(
    ([e]) => e instanceof CustomEvent && e.type === QUEUE_SYNCED_EVENT,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe("mutate", () => {
  it("purga (emite QUEUE_SYNCED_EVENT) aunque la action lance, y re-lanza el error", async () => {
    const spy = vi.spyOn(window, "dispatchEvent");
    await expect(mutate(() => Promise.reject(new Error("NEXT_REDIRECT")))).rejects.toThrow("NEXT_REDIRECT");
    expect(emitted(spy)).toBe(true);
  });

  it("emite el evento cuando la action devuelve {ok:true}", async () => {
    const spy = vi.spyOn(window, "dispatchEvent");
    await mutate(() => Promise.resolve({ ok: true }));
    expect(emitted(spy)).toBe(true);
  });

  it("NO emite el evento cuando la action devuelve {ok:false}", async () => {
    const spy = vi.spyOn(window, "dispatchEvent");
    const result = await mutate(() => Promise.resolve({ ok: false, error: "x" }));
    expect(result).toEqual({ ok: false, error: "x" });
    expect(emitted(spy)).toBe(false);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/mutate.test.ts`
Expected: FAIL en el primer caso — hoy `mutate()` no captura el throw, así que nunca llega a emitir el evento antes de propagar.

- [ ] **Step 3: Implementar el cambio mínimo**

En `src/lib/offline-client.ts`:

(a) Agregar el helper `emitSynced()` justo encima de `runOrEnqueue` (después del comentario de bloque de `runOrEnqueue`, antes de `export async function runOrEnqueue`):

```ts
/** Emite el evento global de sync → SyncRefresh purga el HTML_CACHE del SW y
 *  hace router.refresh(). Idempotente y seguro en SSR. */
function emitSynced(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(QUEUE_SYNCED_EVENT, { detail: { ok: 1 } }));
  }
}
```

(b) En `runOrEnqueue`, reemplazar el bloque de dispatch dentro de `if (result.ok) { ... }`:

```ts
      // Mutation ONLINE exitosa: emitir evento para que SyncRefresh purgue
      // el cache HTML del SW y haga router.refresh(). Sin esto, el SW seguiría
      // sirviendo HTML stale (stale-while-revalidate) en la próxima navegación.
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(QUEUE_SYNCED_EVENT, { detail: { ok: 1 } }));
      }
```

por:

```ts
      // Mutation ONLINE exitosa: purgar el HTML_CACHE del SW y refrescar.
      emitSynced();
```

(c) Reemplazar la función `mutate` completa por:

```ts
export async function mutate<T>(
  action: Promise<T> | (() => Promise<T>),
): Promise<T> {
  try {
    const result = await (typeof action === "function" ? action() : action);
    // Emitimos salvo que el resultado indique fallo explícito ({ok:false}).
    // Esto cubre acciones que devuelven {ok:true}, void, o {ok:true, redirectTo}.
    const indicatesFailure =
      result != null &&
      typeof result === "object" &&
      "ok" in result &&
      (result as { ok: boolean }).ok === false;
    if (!indicatesFailure) emitSynced();
    return result;
  } catch (err) {
    // La action lanzó (p.ej. un redirect() → NEXT_REDIRECT, o un error
    // inesperado). Purgamos igual para que el SW no sirva HTML stale tras la
    // mutación, y re-lanzamos para que el caller maneje el error/redirect.
    emitSynced();
    throw err;
  }
}
```

Nota: `emitSynced` debe estar declarada antes de su uso en `runOrEnqueue` (es una `function` declaration, así que el hoisting la cubre dentro del módulo).

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npx vitest run tests/mutate.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add tests/mutate.test.ts src/lib/offline-client.ts
git commit -m "fix(offline): mutate() purga el cache del SW aunque la action lance (defensa en profundidad)"
```

---

### Task 5: Guardrail — ninguna action mutante usa `redirect()`

**Files:**
- Create: `tests/no-redirect-in-mutations.test.ts`

- [ ] **Step 1: Escribir el guardrail (debe pasar verde tras Tasks 1-2)**

Crear `tests/no-redirect-in-mutations.test.ts`:

```ts
// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SERVER_DIR = join(process.cwd(), "src", "server");

// Escritura Prisma: db.<model>.(create|update|delete|upsert|*Many)(
const WRITE_RX = /\bdb\.\w+\.(create|update|delete|upsert|createMany|updateMany|deleteMany)\s*\(/;
const REDIRECT_RX = /\bredirect\s*\(/;
// Escape hatch por función (raro): comentario dentro del cuerpo.
const OPT_OUT = "sw-cache-safe: redirect intencional";

/** Quita comentarios de línea y de bloque. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

/** Itera el cuerpo RAW (con comentarios) de cada `export async function NAME(`.
 *  Hace brace-matching sobre la fuente SIN comentarios para no tropezar con
 *  llaves que aparezcan dentro de comentarios. */
function* functionBodies(raw: string): Generator<{ name: string; rawBody: string }> {
  const noComments = stripComments(raw);
  const rx = /export\s+async\s+function\s+(\w+)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(noComments))) {
    const name = m[1];
    let i = noComments.indexOf("{", rx.lastIndex);
    if (i === -1) continue;
    const start = i;
    let depth = 0;
    for (; i < noComments.length; i++) {
      if (noComments[i] === "{") depth++;
      else if (noComments[i] === "}") {
        depth--;
        if (depth === 0) { i++; break; }
      }
    }
    // El cuerpo sin comentarios es suficiente para los RX de write/redirect;
    // para el opt-out miramos el mismo rango pero tolerando que el comentario
    // ya fue removido → chequeamos el raw completo por nombre de función.
    yield { name, rawBody: noComments.slice(start, i) };
  }
}

describe("guardrail: ninguna server action mutante usa redirect()", () => {
  const files = readdirSync(SERVER_DIR).filter((f) => f.endsWith(".ts"));

  for (const file of files) {
    it(`${file}: sin redirect() tras escritura Prisma`, () => {
      const raw = readFileSync(join(SERVER_DIR, file), "utf8");
      const hasOptOut = raw.includes(OPT_OUT);
      const offenders: string[] = [];
      for (const { name, rawBody } of functionBodies(raw)) {
        if (WRITE_RX.test(rawBody) && REDIRECT_RX.test(rawBody) && !hasOptOut) {
          offenders.push(name);
        }
      }
      expect(
        offenders,
        `redirect() tras escritura Prisma en ${file}: ${offenders.join(", ")}. ` +
          `Devolvé {ok, redirectTo} y navegá client-side (ver spec), o marcá la ` +
          `función con "// ${OPT_OUT}" si el redirect es realmente intencional.`,
      ).toEqual([]);
    });
  }
});
```

Nota: el opt-out es a nivel de archivo (si algún día hace falta). Hoy ningún archivo lo necesita.

- [ ] **Step 2: Correr el guardrail y verificar que pasa**

Run: `npx vitest run tests/no-redirect-in-mutations.test.ts`
Expected: PASS (un test por archivo en `src/server/`). Si Tasks 1-2 no estuvieran hechas, fallaría señalando `deleteStudent` / `deleteSession`.

- [ ] **Step 3: Verificación de que el guardrail realmente atrapa el bug**

Temporalmente, reintroducir el bug para confirmar que el test enrojece: en `src/server/students.ts`, agregar `import { redirect } from "next/navigation";` y una línea `redirect("/students");` antes del `return` de `deleteStudent`.

Run: `npx vitest run tests/no-redirect-in-mutations.test.ts`
Expected: FAIL señalando `students.ts: ... deleteStudent`.

Luego **revertir** ese cambio:

```bash
git checkout src/server/students.ts
```

Run: `npx vitest run tests/no-redirect-in-mutations.test.ts`
Expected: PASS de nuevo.

- [ ] **Step 4: Commit**

```bash
git add tests/no-redirect-in-mutations.test.ts
git commit -m "test(guardrail): fallar si una server action mutante usa redirect()"
```

---

### Task 6: Verificación integral + manual

**Files:** ninguno (solo verificación).

- [ ] **Step 1: Suite completa + typecheck + lint**

Run: `npm run test`
Expected: toda la suite en verde (incluye los 4 nuevos archivos de test).

Run: `npm run typecheck`
Expected: sin errores.

Run: `npm run lint`
Expected: sin errores nuevos (verificar que no quedó el import `redirect` sin usar en `students.ts`/`sessions.ts`).

- [ ] **Step 2: Verificación manual con la app (Playwright / webapp-testing)**

Levantar la app en producción-like (`npm run build && npm start`) para que el service worker esté activo (en dev no se registra: ver `service-worker-register.tsx`). Luego, con un estudiante y una sesión de prueba:

1. Borrar una **sesión** desde `/sessions/[id]` → confirmar que navega al perfil del estudiante y la sesión borrada **no aparece**, ni siquiera tras recargar (F5).
2. Borrar un **estudiante** desde `/students/[id]` → confirmar que navega a `/students` y el estudiante **no aparece** en la lista, ni tras recargar.

Expected: en ambos casos el ítem borrado no reaparece (era el síntoma de cache stale del SW).

- [ ] **Step 3: Commit (si hubo ajustes de la verificación)**

Si la verificación no requirió cambios, no hay commit. Si algo falló, corregir siguiendo systematic-debugging y commitear el fix antes de cerrar.

---

## Notas de integración

- El SW solo se registra en `NODE_ENV === "production"` (`service-worker-register.tsx:7`), por eso la verificación manual del Step 2 de Task 6 necesita `build`/`start`, no `dev`.
- Tras el merge, el deploy a Vercel aplica solo; no hay que bumpear la versión del `HTML_CACHE` (`sw.js`) porque la lógica del SW no cambia — solo cambia quién dispara la purga.
- No se tocan los flujos pre-app (`accept-button.tsx`, `organization-form.tsx`) por decisión de alcance.
