# Objetivos de largo plazo (B) — Diseño

Fecha: 2026-12-12

## Objetivo

Agregar **objetivos de largo plazo (LTG)** por estudiante, que **agrupan** los
objetivos de corto plazo (STOs, feature A) de distintas conductas bajo una meta
con **fecha objetivo**, **progreso global**, **estado dominado** propio y **modo de
secuenciación** (secuencial/paralelo) que **manda sobre el modo del método** para
sus STOs. Usa el gancho `Objective.goalId` que A dejó reservado. A no se reescribe.

## Decisiones (del brainstorming)

- **Rol del LTG:** agrupar + progreso + secuenciar entre conductas + fecha y estado
  dominado propios (la opción más completa).
- **Dominio:** la app **sugiere** cuando todos sus STOs están dominados y el usuario
  **confirma** (guarda `masteredAt`). Mismo patrón que A.
- **Gestión:** **todo en el perfil del estudiante** (crear LTG + asignar/desasignar
  STOs existentes con checkboxes). La edición del método NO se toca.
- **Ver progreso:** en el **perfil** (sección LTG) **y en Reportes** (resumen por
  estudiante).
- **Secuenciación:** el LTG tiene **modo propio** que manda sobre el método para sus
  STOs; en secuencial, al dominar un STO del LTG se activa el siguiente del LTG
  (aunque sea otra conducta).
- **Enfoque técnico:** `goalOrder` en `Objective` + derivación "goal-first" (una sola
  fuente de verdad). Descartado: reusar `order` (es por-método, colisiona entre
  conductas) y guardar el estado activo/pendiente en la DB (A evitó guardar `status`).

## 1. Modelo de datos

```prisma
model Goal {
  id          String    @id @default(cuid())
  studentId   String
  name        String
  description String?
  targetDate  DateTime?                        // fecha objetivo (opcional)
  mode        String    @default("parallel")   // "sequential" | "parallel"
  order       Int       @default(0)            // orden de los LTG en la lista del estudiante
  masteredAt  DateTime?                         // null = no dominado; se confirma (sugerido)
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  student     Student     @relation(fields: [studentId], references: [id], onDelete: Cascade)
  objectives  Objective[]

  @@index([studentId])
}
```

- **`Objective`** (A): agregar `goalOrder Int @default(0)` (orden del STO *dentro del
  LTG*, cruzando conductas) y la relación
  `goal Goal? @relation(fields: [goalId], references: [id], onDelete: SetNull)`.
  `goalId String?` ya existe. **`onDelete: SetNull`**: borrar un LTG **desasigna** sus
  STOs (no los borra) → vuelven al modo de su método.
- **`Student`**: agregar `goals Goal[]`.
- **Scoping por organización** vía `student.organizationId` (patrón de A: no se guarda
  `organizationId` directo en `Goal`; se verifica por la relación).
- Migración **aditiva** (Neon São Paulo): tabla `Goal` nueva, columna `goalOrder` con
  default, FK en `goalId`.

## 2. Helpers puros (reusan A)

Archivo `src/lib/reports/objectives.ts` (junto a `evaluateMastery` /
`deriveObjectiveStates` de A).

```ts
type ObjForState = {
  id: string; behaviorMethodId: string; goalId: string | null;
  order: number; goalOrder: number; masteredAt: string | null;
};

// Deriva el estado (pending|active|mastered) de TODOS los STOs de un estudiante,
// respetando el override del LTG:
//  - STOs con goalId → se agrupan por goalId y se derivan con goalModes[goalId]
//    ordenando por goalOrder.
//  - STOs sueltos (goalId null) → se agrupan por behaviorMethodId y se derivan con
//    methodModes[mid] ordenando por order (idéntico a A).
// Internamente reusa deriveObjectiveStates (se le pasan los del grupo de goal con
// order := goalOrder). Devuelve todos con su state.
export function deriveStudentObjectiveStates<T extends ObjForState>(
  objectives: T[],
  methodModes: Record<string, "sequential" | "parallel">,
  goalModes: Record<string, "sequential" | "parallel">,
): (T & { state: ObjectiveState })[];

// Progreso de un LTG a partir de sus STOs (masteredAt string | null) y el
// masteredAt del propio goal.
export function goalProgress(
  objectives: { masteredAt: string | null }[],
  goalMasteredAt: string | null,
): { total: number; mastered: number; allMastered: boolean; suggestMastered: boolean };
// total = cantidad de STOs; mastered = con masteredAt; allMastered = total>0 &&
// mastered===total; suggestMastered = allMastered && !goalMasteredAt.
```

Un método secuencial con STOs en un LTG: su derivación por-método **solo** considera
los STOs **sueltos**; los del LTG los gobierna el LTG. Tests: override
secuencial/paralelo, mixto (sueltos + de goal en el mismo método), goal con dominados
intermedios, `goalProgress` (0/0, parcial, completo, ya dominado).

## 3. Server actions

Archivo `src/server/goals.ts` ("use server"). Scoping por org vía `student`/`goal`
(helpers `ownsStudent`, `ownsGoal` análogos a `ownsMethod`/`ownsObjective` de A). Zod
en todas. `revalidatePath` del perfil del estudiante y `/reports`.

- `createGoal({ studentId, name, description?, targetDate?, mode })` → `order = max+1`.
  Verifica que el estudiante sea de la org. Devuelve `{ ok, id } | { ok:false, error }`.
- `updateGoal(id, { name, description?, targetDate? })`.
- `setGoalMode(id, mode: "sequential" | "parallel")`.
- `deleteGoal(id)` (FK SetNull desasigna sus STOs).
- `reorderGoals(studentId, orderedIds: string[])`.
- `assignObjectiveToGoal(objectiveId, goalId)` → set `goalId` + `goalOrder = (max goalOrder del goal)+1`.
  Verifica que **el objetivo y el goal sean del mismo estudiante** y de la org.
- `unassignObjective(objectiveId)` → `goalId = null`.
- `reorderGoalObjectives(goalId, orderedObjectiveIds: string[])` → reasigna `goalOrder`
  (validado con Zod, doble-scoped por `goalId` como `reorderObjectives` de A).
- `markGoalMastered(goalId, masteredDate: "YYYY-MM-DD")` → set `masteredAt`.

Todas verifican ownership antes de escribir.

## 4. Queries de carga

En `src/server/queries-reports.ts`:

```ts
export type GoalDTO = {
  id: string; name: string; description: string | null;
  targetDate: string | null; mode: "sequential" | "parallel";
  order: number; masteredAt: string | null;           // fechas YYYY-MM-DD
  objectiveIds: string[];                              // STOs asignados, por goalOrder asc
};
export async function listGoalsForStudent(
  organizationId: string, studentId: string,
): Promise<GoalDTO[]>;

export type StudentObjectiveDTO = ObjectiveDTO & {
  behaviorMethodId: string; behaviorName: string; methodType: string;
  goalId: string | null; goalOrder: number;
};
export async function listObjectivesForStudent(
  organizationId: string, studentId: string,
): Promise<StudentObjectiveDTO[]>;   // todos los STOs del alumno, etiquetados para el asignador
```

Reportes carga, además de lo de A, los goals de los estudiantes involucrados para
construir `goalModes` y aplicar el override.

## 5. UI

### 5a. Perfil → "Objetivos de largo plazo" (`GoalManager`, cliente)
`src/app/(app)/students/[id]/_components/goal-manager.tsx` (o ubicación equivalente
siguiendo la estructura del perfil).

- Lista de LTGs (ordenados): nombre · fecha objetivo · chip estado (activo/dominado) ·
  barra **"X/N STOs dominados"**; botones **editar / borrar / ↑↓** (reorder LTG);
  toggle **Secuencial / Paralelo** (`setGoalMode`).
- Dentro de cada LTG: lista de **los STOs del estudiante** (`listObjectivesForStudent`)
  con **checkbox** "pertenece a este LTG" (asignar/desasignar); los asignados muestran
  criterio legible + estado (de la derivación) y botones **↑↓** para reordenar dentro
  del LTG (útil en secuencial).
- Si `suggestMastered` → botón **"Marcar LTG dominado"** (`markGoalMastered` con la
  **fecha de hoy**; el LTG no tiene una serie única de la que anclar otra fecha).
- Form de alta: nombre, descripción (opc), fecha objetivo (opc), modo.
- Todas las mutaciones vía `mutate()` (→ `SyncRefresh` purga cache del SW + refresca),
  como `PhaseManager`/`ObjectiveManager`.
- La página de perfil carga `listGoalsForStudent` + `listObjectivesForStudent` y los
  pasa al manager.

### 5b. Reportes → sección LTG (resumen, por estudiante)
Una tarjeta "Objetivos de largo plazo" que lista los LTGs del estudiante con progreso,
fecha, estado y el **STO activo** (en secuencial). **Solo lectura** (la gestión vive en
el perfil).

### 5c. Reportes → Por método (override + badge)
Las tarjetas por método pasan a usar `deriveStudentObjectiveStates` (nivel estudiante)
en vez de `deriveObjectiveStates` (nivel método), así un STO de un LTG muestra el estado
**derivado por el LTG**. Se agrega un badge **"LTG: ‹nombre›"** en los STOs asignados.

## 6. Alcance

**v1 (B):** modelo `Goal` + `goalOrder` + migración; helpers
(`deriveStudentObjectiveStates`, `goalProgress`) con tests; server actions
CRUD/assign/unassign/reorder/mode/mastered con scoping; queries `listGoalsForStudent` +
`listObjectivesForStudent`; `GoalManager` en el perfil; sección LTG en Reportes; override
+ badge en Por método.

**Fuera de v1:** plantillas de metas; metas multi-estudiante; condiciones de
"N instructores/contextos"; notificaciones/alertas de dominio; gráfico dedicado del LTG.

## 7. Plan incremental (para el writing-plans)

1. Modelo `Goal` + `goalOrder` + relación + migración.
2. Helpers `deriveStudentObjectiveStates` + `goalProgress` con tests.
3. Server actions `goals.ts` con tests de ownership.
4. Queries `listGoalsForStudent` + `listObjectivesForStudent`.
5. `GoalManager` en el perfil (crear/asignar/progreso/confirmar dominado).
6. Override en la derivación de Reportes Por método + badge "LTG".
7. Sección LTG (resumen) en Reportes.
8. Verificación manual (Playwright).

## 8. Edge cases

- Borrar un LTG → `goalId` SetNull en sus STOs → vuelven al modo de su método.
- LTG con 0 STOs → progreso 0/0, sin activo, nunca sugiere dominado.
- Reasignar un STO a otro LTG → `goalOrder` se recalcula (max+1 del nuevo goal).
- STO en LTG secuencial → la tarjeta del método muestra el estado derivado por el LTG
  (active/pending) + badge "LTG".
- Un STO solo puede pertenecer a **un** LTG (FK `goalId` único por fila).
- `targetDate` fuera del rango de datos no afecta nada (el LTG no dibuja serie).

## 9. Testing

- **Unit:** `deriveStudentObjectiveStates` (override secuencial/paralelo; mixto sueltos +
  de goal en el mismo método; goal con dominados intermedios) y `goalProgress`
  (0/0, parcial, completo, ya dominado).
- **Unit/server:** ownership por organización y rechazo de **asignación cruzada entre
  estudiantes** en `assignObjectiveToGoal` (mocks como A).
- **Manual/Playwright:** crear LTG; asignar STOs de ≥2 conductas; ver progreso; en
  secuencial, dominar un STO y ver que se activa el siguiente del LTG (cross-método);
  confirmar LTG dominado; verlo en Reportes.

## 10. Gancho ya cumplido / relación con A

B es una **capa por encima de A**: no modifica el modelo de `Objective` salvo sumar
`goalOrder` + la relación `goal`. Los STOs sin `goalId` siguen comportándose
exactamente como en A (modo del método). Ver spec de A:
`docs/superpowers/specs/2026-12-11-short-term-objectives-design.md`.
