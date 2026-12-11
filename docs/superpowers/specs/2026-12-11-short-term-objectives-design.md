# Objetivos de corto plazo (A) — Diseño

Fecha: 2026-12-11

## Objetivo

Permitir definir **objetivos de corto plazo (STOs)** por conducta (`BehaviorMethod`),
con **criterio de dominio** auto-evaluado contra las mediciones, en modo
**secuencial (concatenado)** o **paralelo**. Sigue la convención ABA (STO con
mastery criterion escrito de antemano). Se diseña con un **gancho para B** (agrupar
STOs bajo un objetivo de largo plazo) que se sumará después sin retrabajo.

## Decisiones (del brainstorming)

- **Nivel:** objetivo por `BehaviorMethod` (A). Campo `goalId` nullable reservado para B.
- **Criterio de dominio:** `dirección (≥/≤) + valor objetivo + N sesiones consecutivas`.
- **Dominio:** la app **sugiere** ("criterio cumplido") y el usuario **confirma**.
- **Modo:** secuencial o paralelo, configurable por método.
- **Dónde:** CRUD en el perfil (página de edición del método); ver/confirmar en Reportes → Por método.
- **Gráfico:** línea horizontal de meta del objetivo activo + marca vertical de dominio al confirmarlo. Independiente de las líneas de fase.

## 1. Modelo de datos

```prisma
model Objective {
  id               String         @id @default(cuid())
  behaviorMethodId String
  goalId           String?        // GANCHO para B (en A siempre null)
  name             String
  description      String?
  direction        ObjectiveDirection          // GTE | LTE
  targetValue      Float                        // umbral, en la unidad del método (% o número)
  consecutiveSessions Int         @default(3)
  order            Int            @default(0)   // para secuenciar
  masteredAt       DateTime?                     // null = no dominado (estado activo/pendiente se DERIVA)
  createdAt        DateTime       @default(now())
  updatedAt        DateTime       @updatedAt

  behaviorMethod BehaviorMethod @relation(fields: [behaviorMethodId], references: [id], onDelete: Cascade)

  @@index([behaviorMethodId])
}

enum ObjectiveDirection {
  GTE
  LTE
}
```

- `BehaviorMethod`: agregar relación `objectives Objective[]` y campo
  `objectivesMode String @default("parallel")` ("sequential" | "parallel").
- **No se almacena `status`**: `mastered` sale de `masteredAt`; `active/pending` se
  **deriva** (ver helper). Evita mantener un estado en sync.
- Migración aditiva (Neon São Paulo).

## 2. Helpers puros (reusan la tendencia que ya calcula el chart)

Archivo nuevo `src/lib/reports/objectives.ts`. Operan sobre `TrendPoint[]`
(`{ date, value, count }`, ya ordenado asc) de `aggregations.ts`.

```ts
export type ObjectiveDir = "GTE" | "LTE";

// Evalúa el criterio: mira la RACHA final de puntos consecutivos que cumplen.
// streak = cuántos de los últimos puntos (hasta n) cumplen seguido desde el más
// reciente hacia atrás; met = streak >= n; metAtDate = fecha del punto más
// reciente cuando met (donde va la marca de dominio).
export function evaluateMastery(
  points: { date: string; value: number }[],
  direction: ObjectiveDir,
  targetValue: number,
  n: number,
): { met: boolean; streak: number; metAtDate: string | null };

// Deriva el estado de cada objetivo: "mastered" si masteredAt; si no, en
// "parallel" → "active"; en "sequential" → "active" solo el de menor order no
// dominado, el resto "pending". Objetivos ordenados por `order` asc.
export type ObjectiveState = "pending" | "active" | "mastered";
export function deriveObjectiveStates<T extends { order: number; masteredAt: string | null }>(
  objectives: T[],
  mode: "sequential" | "parallel",
): (T & { state: ObjectiveState })[];
```

Ambos con tests unitarios (varios casos: racha parcial/completa, GTE/LTE, pocos
puntos, secuencial con dominados intermedios, paralelo).

## 3. Server actions

Archivo nuevo `src/server/objectives.ts`. Scoping por organización vía
`behaviorMethod.organizationId` (patrón de `phases.ts`). `revalidatePath("/reports")`
y de la página de edición del método.

- `createObjective({ behaviorMethodId, name, description?, direction, targetValue, consecutiveSessions })`
  → asigna `order = (max order del método) + 1`. Valida con Zod. Verifica que el
  método sea de la org. Devuelve `{ ok, id } | { ok:false, error }`.
- `updateObjective(id, { name, description?, direction, targetValue, consecutiveSessions })`.
- `deleteObjective(id)`.
- `reorderObjectives(behaviorMethodId, orderedIds: string[])` → reasigna `order` según el array (para up/down).
- `setObjectivesMode(behaviorMethodId, mode: "sequential" | "parallel")`.
- `markObjectiveMastered(id, masteredDate: string /* YYYY-MM-DD */)` → set `masteredAt`.
  (En secuencial, el siguiente se vuelve "active" solo por la derivación; no hay
  escritura extra.)

Todas verifican ownership antes de escribir.

## 4. Query de carga

En `src/server/queries-reports.ts`:
```ts
export type ObjectiveDTO = {
  id: string; name: string; description: string | null;
  direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number;
  order: number; masteredAt: string | null; // YYYY-MM-DD
};
export async function listObjectivesForMethods(
  organizationId: string, methodIds: string[],
): Promise<Record<string, { mode: "sequential" | "parallel"; objectives: ObjectiveDTO[] }>>;
// agrupado por behaviorMethodId; objectives ordenados por `order` asc; `mode` =
// objectivesMode del método. Un solo map lleva modo + objetivos a la UI.
```

## 5. UI

### 5a. Perfil → edición del método (CRUD) — `students/[id]/behaviors/[bmId]/edit`
Debajo del `BehaviorMethodForm`, una Card nueva con `ObjectiveManager` (cliente):
- Toggle **Secuencial / Paralelo** (llama `setObjectivesMode`).
- Lista de objetivos (ordenada) con: nombre, criterio legible ("≥ 80% · 3 sesiones"),
  estado (chip: activo/pendiente/dominado), botones **↑/↓** (reorder, útil en
  secuencial), **editar**, **borrar**.
- Form de alta: nombre, descripción (opcional), dirección (≥/≤), valor, N sesiones.
- La página carga los objetivos del método (`listObjectivesForMethods` con `[bmId]`)
  + `objectivesMode`, y los pasa al manager.
- Mutaciones vía `mutate()` (→ `SyncRefresh` purga cache del SW + refresca), como `PhaseManager`.

### 5b. Reportes → Por método (ver + confirmar) — card de cada método
Debajo del gráfico (junto a `PhaseManager`), un `ObjectiveProgress` (cliente) por método:
- Para cada objetivo **activo**: nombre + criterio + **progreso** ("2/3 sesiones",
  del `streak` del helper). Si `met` → botón **"Marcar dominado"** (llama
  `markObjectiveMastered(id, metAtDate)` vía `mutate()`).
- Lista compacta de dominados (nombre · fecha).
- El `TrendChart` recibe los objetivos del método (ver 6).

El `MethodTab` recibe `objectivesByMethod` (el map `{ mode, objectives }` por
método de la query), igual que `phasesByMethod`.

## 6. Render en el gráfico (`TrendChart`)

Nuevo prop opcional `objectives?: { id, name, direction, targetValue, state, masteredAt }[]`.
- **Activo** → `<ReferenceLine y={targetValue} strokeDasharray label={name|meta} />`
  (línea **horizontal** de meta; YAxis ya existe).
- **Dominado** → `<ReferenceLine x={anchor} strokeDasharray label={name} />` donde
  `anchor = phaseAnchorDate(dates, masteredAt)` (reusa el helper de fases); marca
  **vertical** de dominio.
- **Pendiente** → no dibuja nada.
Colores distintos a las fases (ej. meta en color de acento tenue) para no confundir.

## 7. Gancho para B (sin retrabajo)

`Objective.goalId` nullable ya existe. B agregará `Goal` (LTG del estudiante) y
`Goal.mode`; los objetivos con `goalId` usarán el modo del goal, los sueltos el del
método. Nada de A se reescribe.

## 8. Edge cases

- Método sin mediciones suficientes (< N puntos) → progreso "0/N", nunca `met`.
- `targetValue` fuera del rango del eje → la línea de meta igual se dibuja (recharts extiende el dominio).
- Dominio con `masteredAt` fuera del rango de datos → la marca se ancla a la primera fecha ≥ (o se omite si es posterior a todo), igual que las fases.
- Borrar un objetivo activo en secuencial → el siguiente pasa a activo por derivación.
- Reorder en secuencial cambia cuál está activo (por derivación).

## 9. Alcance

**v1 (A):** modelo `Objective` + `objectivesMode` + migración; helpers
(`evaluateMastery`, `deriveObjectiveStates`) con tests; server actions CRUD/reorder/
mode/mastered con scoping; query de carga; `ObjectiveManager` en edición del método;
`ObjectiveProgress` + líneas de meta/marca de dominio en Reportes Por método.

**Fuera de v1:** el `Goal`/LTG de B; condiciones de "N instructores/contextos";
objetivos en pestañas General/Por estudiante; notificaciones/alertas de dominio.

## 10. Testing

- **Unit:** `evaluateMastery` (racha, GTE/LTE, pocos puntos, met/metAtDate) y
  `deriveObjectiveStates` (secuencial/paralelo, dominados intermedios).
- **Unit/server:** ownership por organización en los server actions (mocks como
  `phases-actions.test.ts`).
- **Manual/Playwright:** crear objetivo en edición del método; verlo en Reportes con
  línea de meta + progreso; forzar datos que cumplan → confirmar "Marcar dominado" →
  aparece la marca de dominio; probar modo secuencial (se activa el siguiente).
