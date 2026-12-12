# Objetivos de largo plazo (B) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agregar objetivos de largo plazo (LTG) por estudiante que agrupan STOs (feature A) de distintas conductas, con progreso global, fecha, estado dominado y un modo (secuencial/paralelo) que manda sobre el del método para sus STOs.

**Architecture:** Modelo `Goal` (del estudiante) + `Objective.goalId`/`goalOrder` (gancho de A). Un helper puro deriva estados a nivel estudiante ("goal-first"): los STOs con `goalId` se derivan por LTG, los sueltos por método (como A). Gestión en el perfil (`GoalManager`), progreso también en Reportes.

**Tech Stack:** Next.js 16 (App Router, RSC, server actions), Prisma + Postgres (Neon), Zod, vitest, recharts. Spec: `docs/superpowers/specs/2026-12-12-long-term-goals-design.md`.

**Convenciones del repo (leer antes de empezar):**
- Server actions: `"use server"`, `requireOrganization()`, scoping por org, Zod, `revalidatePath`. Patrón de referencia: `src/server/objectives.ts`.
- Mutaciones de cliente vía `mutate()` de `@/lib/offline-client` (dispara refresh del SW). Patrón: `src/app/(app)/reports/_components/objective-manager.tsx`.
- Helpers puros con tests en `src/lib/reports/objectives.ts` (ya contiene `evaluateMastery`, `deriveObjectiveStates`, `ObjectiveState`).
- Tests: `vitest run`. DB local de dev: `localhost:5433/databa_dev` (ver `.env.local`). `prisma migrate dev` corre local; prod aplica en el build con `prisma migrate deploy`.
- **Gotcha conocido:** controles `disabled`/no-renderizados no viajan en el FormData manual. (No aplica acá: el `GoalManager` usa objetos, no FormData, como `ObjectiveManager`.)

---

## Task 1: Modelo `Goal` + `goalOrder` + migración

**Files:**
- Modify: `prisma/schema.prisma` (modelo `Objective`, `Student`; nuevo `Goal`)
- Create: `prisma/migrations/<timestamp>_add_goal/migration.sql` (lo genera Prisma)

- [ ] **Step 1: Agregar el modelo `Goal` a `prisma/schema.prisma`** (justo después del modelo `Objective`)

```prisma
model Goal {
  id          String    @id @default(cuid())
  studentId   String
  name        String
  description String?
  targetDate  DateTime?
  mode        String    @default("parallel") // "sequential" | "parallel"
  order       Int       @default(0)
  masteredAt  DateTime?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  student    Student     @relation(fields: [studentId], references: [id], onDelete: Cascade)
  objectives Objective[]

  @@index([studentId])
}
```

- [ ] **Step 2: Agregar `goalOrder` + relación `goal` al modelo `Objective`**

En `model Objective`, agregar el campo `goalOrder` (debajo de `order`) y la relación `goal` (debajo de la relación `behaviorMethod`):

```prisma
  order               Int                @default(0)
  goalOrder           Int                @default(0)
```
```prisma
  behaviorMethod BehaviorMethod @relation(fields: [behaviorMethodId], references: [id], onDelete: Cascade)
  goal           Goal?          @relation(fields: [goalId], references: [id], onDelete: SetNull)
```

- [ ] **Step 3: Agregar la relación inversa en `Student`**

En `model Student`, en el bloque de relaciones, agregar:

```prisma
  goals            Goal[]
```

- [ ] **Step 4: Generar la migración y el client**

Run: `npx prisma migrate dev --name add_goal`
Expected: crea `prisma/migrations/<timestamp>_add_goal/migration.sql` con `CREATE TABLE "Goal"`, `ALTER TABLE "Objective" ADD COLUMN "goalOrder"`, el FK de `goalId`, y regenera el client sin errores.

- [ ] **Step 5: Verificar typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(goals): modelo Goal + goalOrder + migración"
```

---

## Task 2: Helpers `deriveStudentObjectiveStates` + `goalProgress`

**Files:**
- Modify: `src/lib/reports/objectives.ts`
- Test: `tests/goals.test.ts`

- [ ] **Step 1: Escribir el test que falla** (`tests/goals.test.ts`)

```ts
import { describe, it, expect } from "vitest";
import { deriveStudentObjectiveStates, goalProgress } from "@/lib/reports/objectives";

type O = {
  id: string; behaviorMethodId: string; goalId: string | null;
  order: number; goalOrder: number; masteredAt: string | null;
};
const o = (id: string, p: Partial<O>): O => ({
  id, behaviorMethodId: "m1", goalId: null, order: 0, goalOrder: 0, masteredAt: null, ...p,
});

describe("deriveStudentObjectiveStates", () => {
  it("STOs sueltos: se derivan por método (como A)", () => {
    const objs = [o("a", { behaviorMethodId: "m1", order: 0 }), o("b", { behaviorMethodId: "m1", order: 1 })];
    const r = deriveStudentObjectiveStates(objs, { m1: "sequential" }, {});
    expect(r.find((x) => x.id === "a")!.state).toBe("active");
    expect(r.find((x) => x.id === "b")!.state).toBe("pending");
  });

  it("STOs de un LTG secuencial: el modo del LTG manda, ordena por goalOrder cruzando métodos", () => {
    const objs = [
      o("a", { behaviorMethodId: "m1", goalId: "g1", goalOrder: 0 }),
      o("b", { behaviorMethodId: "m2", goalId: "g1", goalOrder: 1 }),
    ];
    const r = deriveStudentObjectiveStates(objs, { m1: "parallel", m2: "parallel" }, { g1: "sequential" });
    expect(r.find((x) => x.id === "a")!.state).toBe("active");
    expect(r.find((x) => x.id === "b")!.state).toBe("pending");
  });

  it("LTG secuencial con el primero dominado → se activa el siguiente", () => {
    const objs = [
      o("a", { goalId: "g1", goalOrder: 0, masteredAt: "2026-05-01" }),
      o("b", { goalId: "g1", goalOrder: 1 }),
    ];
    const r = deriveStudentObjectiveStates(objs, {}, { g1: "sequential" });
    expect(r.find((x) => x.id === "a")!.state).toBe("mastered");
    expect(r.find((x) => x.id === "b")!.state).toBe("active");
  });

  it("mixto: en un mismo método, los sueltos van por el método y los de un LTG por el LTG", () => {
    const objs = [
      o("loose", { behaviorMethodId: "m1", order: 0 }),
      o("goal", { behaviorMethodId: "m1", goalId: "g1", goalOrder: 0 }),
    ];
    const r = deriveStudentObjectiveStates(objs, { m1: "sequential" }, { g1: "parallel" });
    expect(r.find((x) => x.id === "loose")!.state).toBe("active"); // único suelto del método
    expect(r.find((x) => x.id === "goal")!.state).toBe("active");  // LTG paralelo
  });

  it("preserva el `order` original de cada objetivo (no lo pisa con goalOrder)", () => {
    const objs = [o("a", { goalId: "g1", order: 7, goalOrder: 0 })];
    const r = deriveStudentObjectiveStates(objs, {}, { g1: "parallel" });
    expect(r[0].order).toBe(7);
  });
});

describe("goalProgress", () => {
  it("cuenta dominados y sugiere cuando están todos y el goal no está dominado", () => {
    const objs = [{ masteredAt: "2026-05-01" }, { masteredAt: null }];
    expect(goalProgress(objs, null)).toEqual({ total: 2, mastered: 1, allMastered: false, suggestMastered: false });
  });
  it("todos dominados y goal sin masteredAt → suggestMastered true", () => {
    expect(goalProgress([{ masteredAt: "x" }, { masteredAt: "y" }], null)).toEqual({ total: 2, mastered: 2, allMastered: true, suggestMastered: true });
  });
  it("todos dominados pero el goal ya está dominado → no sugiere", () => {
    expect(goalProgress([{ masteredAt: "x" }], "2026-05-02").suggestMastered).toBe(false);
  });
  it("sin STOs → 0/0, no sugiere", () => {
    expect(goalProgress([], null)).toEqual({ total: 0, mastered: 0, allMastered: false, suggestMastered: false });
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/goals.test.ts`
Expected: FAIL — `deriveStudentObjectiveStates`/`goalProgress` no existen.

- [ ] **Step 3: Implementar los helpers** (agregar al final de `src/lib/reports/objectives.ts`)

```ts
/**
 * Deriva el estado de TODOS los STOs de un estudiante respetando el override del
 * LTG: los que tienen goalId se derivan por LTG (goalModes[goalId], ordenando por
 * goalOrder); los sueltos por método (methodModes[mid], ordenando por order, igual
 * que A). Reusa deriveObjectiveStates. Preserva el `order` original de cada STO.
 */
export function deriveStudentObjectiveStates<
  T extends {
    id: string; behaviorMethodId: string; goalId: string | null;
    order: number; goalOrder: number; masteredAt: string | null;
  },
>(
  objectives: T[],
  methodModes: Record<string, "sequential" | "parallel">,
  goalModes: Record<string, "sequential" | "parallel">,
): (T & { state: ObjectiveState })[] {
  const result: (T & { state: ObjectiveState })[] = [];

  // Sueltos → por método (order), idéntico a A.
  const looseByMethod = new Map<string, T[]>();
  for (const o of objectives) {
    if (o.goalId != null) continue;
    const arr = looseByMethod.get(o.behaviorMethodId) ?? [];
    arr.push(o);
    looseByMethod.set(o.behaviorMethodId, arr);
  }
  for (const [mid, group] of looseByMethod) {
    result.push(...deriveObjectiveStates(group, methodModes[mid] ?? "parallel"));
  }

  // De un LTG → por goal (goalOrder manda). Mapeamos goalOrder→order para reusar
  // deriveObjectiveStates y luego restauramos el order original por id.
  const byGoal = new Map<string, T[]>();
  for (const o of objectives) {
    if (o.goalId == null) continue;
    const arr = byGoal.get(o.goalId) ?? [];
    arr.push(o);
    byGoal.set(o.goalId, arr);
  }
  for (const [gid, group] of byGoal) {
    const remapped = group.map((o) => ({ ...o, order: o.goalOrder }));
    const derived = deriveObjectiveStates(remapped, goalModes[gid] ?? "parallel");
    for (const d of derived) {
      const orig = group.find((g) => g.id === d.id)!;
      result.push({ ...d, order: orig.order });
    }
  }

  return result;
}

/** Progreso de un LTG a partir de sus STOs y el masteredAt del propio goal. */
export function goalProgress(
  objectives: { masteredAt: string | null }[],
  goalMasteredAt: string | null,
): { total: number; mastered: number; allMastered: boolean; suggestMastered: boolean } {
  const total = objectives.length;
  const mastered = objectives.filter((o) => o.masteredAt != null).length;
  const allMastered = total > 0 && mastered === total;
  return { total, mastered, allMastered, suggestMastered: allMastered && !goalMasteredAt };
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npx vitest run tests/goals.test.ts`
Expected: PASS (todos).

- [ ] **Step 5: Commit**

```bash
git add src/lib/reports/objectives.ts tests/goals.test.ts
git commit -m "feat(goals): helpers deriveStudentObjectiveStates + goalProgress con tests"
```

---

## Task 3: Server actions `src/server/goals.ts`

**Files:**
- Create: `src/server/goals.ts`
- Test: `tests/goals-actions.test.ts`

- [ ] **Step 1: Escribir el test que falla** (`tests/goals-actions.test.ts`) — enfocado en ownership

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const m = {
    student: { findFirst: vi.fn() },
    goal: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), aggregate: vi.fn() },
    objective: { findFirst: vi.fn(), update: vi.fn(), aggregate: vi.fn() },
  };
  return { mockDb: m };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth-helpers", () => ({
  requireOrganization: vi.fn(async () => ({
    user: { id: "u1", email: "u@e.com", name: "U", memberships: [] },
    organization: { id: "org-1", name: "Org", slug: "org" },
    role: "OWNER",
  })),
}));

import { createGoal, assignObjectiveToGoal } from "@/server/goals";

beforeEach(() => vi.clearAllMocks());

describe("createGoal", () => {
  it("rechaza si el estudiante no es de la org", async () => {
    mockDb.student.findFirst.mockResolvedValueOnce(null);
    const r = await createGoal({ studentId: "s-x", name: "Comunicación", mode: "parallel" });
    expect(r).toEqual({ ok: false, error: "Estudiante no encontrado" });
    expect(mockDb.goal.create).not.toHaveBeenCalled();
  });

  it("crea con order = max+1 cuando el estudiante es de la org", async () => {
    mockDb.student.findFirst.mockResolvedValueOnce({ id: "s-1" });
    mockDb.goal.aggregate.mockResolvedValueOnce({ _max: { order: 2 } });
    mockDb.goal.create.mockResolvedValueOnce({ id: "g-1" });
    const r = await createGoal({ studentId: "s-1", name: "Comunicación", mode: "parallel" });
    expect(r).toEqual({ ok: true, id: "g-1" });
    expect(mockDb.goal.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ studentId: "s-1", order: 3, mode: "parallel" }) }),
    );
  });
});

describe("assignObjectiveToGoal", () => {
  it("rechaza asignar un STO de OTRO estudiante", async () => {
    mockDb.goal.findFirst.mockResolvedValueOnce({ id: "g-1", studentId: "s-1" });
    mockDb.objective.findFirst.mockResolvedValueOnce(null); // no matchea studentId de g-1
    const r = await assignObjectiveToGoal("obj-x", "g-1");
    expect(r).toEqual({ ok: false, error: "Objetivo no encontrado o de otro estudiante" });
    expect(mockDb.objective.update).not.toHaveBeenCalled();
  });

  it("asigna con goalOrder = max+1", async () => {
    mockDb.goal.findFirst.mockResolvedValueOnce({ id: "g-1", studentId: "s-1" });
    mockDb.objective.findFirst.mockResolvedValueOnce({ id: "obj-1" });
    mockDb.objective.aggregate.mockResolvedValueOnce({ _max: { goalOrder: 0 } });
    mockDb.objective.update.mockResolvedValueOnce({ id: "obj-1" });
    const r = await assignObjectiveToGoal("obj-1", "g-1");
    expect(r).toEqual({ ok: true });
    expect(mockDb.objective.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "obj-1" }, data: { goalId: "g-1", goalOrder: 1 } }),
    );
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run tests/goals-actions.test.ts`
Expected: FAIL — `@/server/goals` no existe.

- [ ] **Step 3: Implementar `src/server/goals.ts`**

```ts
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/auth-helpers";

export type GoalResult = { ok: true; id: string } | { ok: false; error: string };
export type GoalOkResult = { ok: true } | { ok: false; error: string };

const bodySchema = z.object({
  name: z.string().trim().min(1, "El nombre es requerido").max(100),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
});
const modeSchema = z.enum(["sequential", "parallel"]);
const orderedIdsSchema = z.array(z.string().min(1)).min(1);

async function ownsStudent(organizationId: string, studentId: string) {
  return db.student.findFirst({ where: { id: studentId, organizationId, deletedAt: null } });
}
async function ownsGoal(organizationId: string, id: string) {
  return db.goal.findFirst({ where: { id, student: { organizationId } }, select: { id: true, studentId: true } });
}
function toDate(d: string): Date {
  return new Date(`${d}T00:00:00.000Z`);
}
function profilePath(studentId: string) {
  return `/students/${studentId}`;
}

export async function createGoal(input: {
  studentId: string; name: string; description?: string; targetDate?: string; mode: "sequential" | "parallel";
}): Promise<GoalResult> {
  const { organization } = await requireOrganization();
  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (!modeSchema.safeParse(input.mode).success) return { ok: false, error: "Modo inválido" };
  if (!(await ownsStudent(organization.id, input.studentId))) return { ok: false, error: "Estudiante no encontrado" };

  const max = await db.goal.aggregate({ where: { studentId: input.studentId }, _max: { order: true } });
  const goal = await db.goal.create({
    data: {
      studentId: input.studentId,
      name: parsed.data.name,
      description: parsed.data.description ? parsed.data.description : null,
      targetDate: parsed.data.targetDate ? toDate(parsed.data.targetDate) : null,
      mode: input.mode,
      order: (max._max.order ?? -1) + 1,
    },
  });
  revalidatePath(profilePath(input.studentId));
  revalidatePath("/reports");
  return { ok: true, id: goal.id };
}

export async function updateGoal(
  id: string,
  input: { name: string; description?: string; targetDate?: string },
): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const goal = await ownsGoal(organization.id, id);
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  await db.goal.update({
    where: { id },
    data: {
      name: parsed.data.name,
      description: parsed.data.description ? parsed.data.description : null,
      targetDate: parsed.data.targetDate ? toDate(parsed.data.targetDate) : null,
    },
  });
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function setGoalMode(id: string, mode: "sequential" | "parallel"): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  if (!modeSchema.safeParse(mode).success) return { ok: false, error: "Modo inválido" };
  const goal = await ownsGoal(organization.id, id);
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  await db.goal.update({ where: { id }, data: { mode } });
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function deleteGoal(id: string): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  const goal = await ownsGoal(organization.id, id);
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  await db.goal.delete({ where: { id } }); // FK SetNull desasigna sus STOs
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function reorderGoals(studentId: string, orderedIds: string[]): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  if (!orderedIdsSchema.safeParse(orderedIds).success) return { ok: false, error: "Orden inválido" };
  if (!(await ownsStudent(organization.id, studentId))) return { ok: false, error: "Estudiante no encontrado" };
  await db.$transaction(
    orderedIds.map((id, i) => db.goal.updateMany({ where: { id, studentId }, data: { order: i } })),
  );
  revalidatePath(profilePath(studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function assignObjectiveToGoal(objectiveId: string, goalId: string): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  const goal = await db.goal.findFirst({
    where: { id: goalId, student: { organizationId: organization.id } },
    select: { id: true, studentId: true },
  });
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  const obj = await db.objective.findFirst({
    where: { id: objectiveId, behaviorMethod: { organizationId: organization.id, studentId: goal.studentId } },
    select: { id: true },
  });
  if (!obj) return { ok: false, error: "Objetivo no encontrado o de otro estudiante" };
  const max = await db.objective.aggregate({ where: { goalId }, _max: { goalOrder: true } });
  await db.objective.update({ where: { id: objectiveId }, data: { goalId, goalOrder: (max._max.goalOrder ?? -1) + 1 } });
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function unassignObjective(objectiveId: string): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  const obj = await db.objective.findFirst({
    where: { id: objectiveId, behaviorMethod: { organizationId: organization.id } },
    select: { id: true, behaviorMethod: { select: { studentId: true } } },
  });
  if (!obj) return { ok: false, error: "Objetivo no encontrado" };
  await db.objective.update({ where: { id: objectiveId }, data: { goalId: null } });
  revalidatePath(profilePath(obj.behaviorMethod.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function reorderGoalObjectives(goalId: string, orderedObjectiveIds: string[]): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  if (!orderedIdsSchema.safeParse(orderedObjectiveIds).success) return { ok: false, error: "Orden inválido" };
  const goal = await ownsGoal(organization.id, goalId);
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  await db.$transaction(
    orderedObjectiveIds.map((id, i) => db.objective.updateMany({ where: { id, goalId }, data: { goalOrder: i } })),
  );
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function markGoalMastered(goalId: string, masteredDate: string): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(masteredDate)) return { ok: false, error: "Fecha inválida" };
  const goal = await ownsGoal(organization.id, goalId);
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  await db.goal.update({ where: { id: goalId }, data: { masteredAt: toDate(masteredDate) } });
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npx vitest run tests/goals-actions.test.ts`
Expected: PASS.

- [ ] **Step 5: Typecheck + commit**

Run: `npx tsc --noEmit` (sin errores)
```bash
git add src/server/goals.ts tests/goals-actions.test.ts
git commit -m "feat(goals): server actions CRUD/assign/reorder/mode/mastered con tests"
```

---

## Task 4: Queries de carga

**Files:**
- Modify: `src/server/queries-reports.ts` (agregar al final)

- [ ] **Step 1: Agregar `GoalDTO` + `listGoalsForStudent`**

```ts
export type GoalDTO = {
  id: string; name: string; description: string | null;
  targetDate: string | null; mode: "sequential" | "parallel";
  order: number; masteredAt: string | null; // fechas YYYY-MM-DD
  objectiveIds: string[]; // STOs asignados, ordenados por goalOrder asc
};

/** LTGs de un estudiante (de la org), ordenados; cada uno con los ids de sus STOs. */
export async function listGoalsForStudent(
  organizationId: string,
  studentId: string,
): Promise<GoalDTO[]> {
  const goals = await db.goal.findMany({
    where: { studentId, student: { organizationId } },
    orderBy: { order: "asc" },
    select: {
      id: true, name: true, description: true, targetDate: true, mode: true, order: true, masteredAt: true,
      objectives: { orderBy: { goalOrder: "asc" }, select: { id: true } },
    },
  });
  return goals.map((g) => ({
    id: g.id, name: g.name, description: g.description,
    targetDate: g.targetDate ? g.targetDate.toISOString().slice(0, 10) : null,
    mode: g.mode === "sequential" ? "sequential" : "parallel",
    order: g.order,
    masteredAt: g.masteredAt ? g.masteredAt.toISOString().slice(0, 10) : null,
    objectiveIds: g.objectives.map((o) => o.id),
  }));
}
```

- [ ] **Step 2: Agregar `StudentObjectiveDTO` + `listObjectivesForStudent`**

```ts
export type StudentObjectiveDTO = ObjectiveDTO & {
  behaviorMethodId: string; behaviorName: string; methodType: string;
  goalId: string | null; goalOrder: number;
};

/** Todos los STOs del estudiante (de la org), etiquetados con su conducta/método. */
export async function listObjectivesForStudent(
  organizationId: string,
  studentId: string,
): Promise<StudentObjectiveDTO[]> {
  const objs = await db.objective.findMany({
    where: { behaviorMethod: { studentId, organizationId, deletedAt: null } },
    orderBy: [{ behaviorMethodId: "asc" }, { order: "asc" }],
    select: {
      id: true, name: true, description: true, direction: true, targetValue: true,
      consecutiveSessions: true, order: true, masteredAt: true, goalId: true, goalOrder: true,
      behaviorMethod: { select: { id: true, behaviorName: true, methodType: true } },
    },
  });
  return objs.map((o) => ({
    id: o.id, name: o.name, description: o.description, direction: o.direction,
    targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions, order: o.order,
    masteredAt: o.masteredAt ? o.masteredAt.toISOString().slice(0, 10) : null,
    goalId: o.goalId, goalOrder: o.goalOrder,
    behaviorMethodId: o.behaviorMethod.id, behaviorName: o.behaviorMethod.behaviorName,
    methodType: o.behaviorMethod.methodType,
  }));
}
```

- [ ] **Step 3: Agregar `listGoalMembership`** (para el override en Reportes; devuelve la membresía COMPLETA de cada goal, independiente del filtro de métodos)

```ts
/**
 * Por cada goalId: su modo y TODOS sus STOs (id, goalOrder, masteredAt). Se usa para
 * derivar el estado goal-first en Reportes sin depender de qué métodos estén filtrados.
 */
export async function listGoalMembership(
  organizationId: string,
  goalIds: string[],
): Promise<Record<string, { mode: "sequential" | "parallel"; objectives: { id: string; goalOrder: number; masteredAt: string | null }[] }>> {
  if (goalIds.length === 0) return {};
  const goals = await db.goal.findMany({
    where: { id: { in: goalIds }, student: { organizationId } },
    select: {
      id: true, mode: true,
      objectives: { orderBy: { goalOrder: "asc" }, select: { id: true, goalOrder: true, masteredAt: true } },
    },
  });
  const out: Record<string, { mode: "sequential" | "parallel"; objectives: { id: string; goalOrder: number; masteredAt: string | null }[] }> = {};
  for (const g of goals) {
    out[g.id] = {
      mode: g.mode === "sequential" ? "sequential" : "parallel",
      objectives: g.objectives.map((o) => ({ id: o.id, goalOrder: o.goalOrder, masteredAt: o.masteredAt ? o.masteredAt.toISOString().slice(0, 10) : null })),
    };
  }
  return out;
}
```

- [ ] **Step 4: Extender `ObjectiveDTO` y `listObjectivesForMethods` con `goalId` + `goalName`** (para el badge y el override en Reportes Por método)

En `src/server/queries-reports.ts`, modificar el tipo `ObjectiveDTO` agregando dos campos:

```ts
export type ObjectiveDTO = {
  id: string; name: string; description: string | null;
  direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number;
  order: number; masteredAt: string | null; // YYYY-MM-DD
  goalId: string | null; goalName: string | null;
};
```

En `listObjectivesForMethods`, agregar al `select` de `objectives`: `goalId: true, goal: { select: { name: true } }`, y en el `.map`, agregar `goalId: o.goalId, goalName: o.goal?.name ?? null`.

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: fallará en `src/app/(app)/reports/page.tsx` y `objective-manager.tsx` por el tipo `ObjectiveDTO` ampliado (campos nuevos). **Eso es esperado y se resuelve en Task 6.** Para este commit, ajustar solo los `.map` de objetos literales que construyen `ObjectiveDTO` si los hubiera; los consumidores se arreglan en Task 6. Si `tsc` marca errores SOLO en page.tsx/objective-manager, continuar; si marca en queries-reports.ts, corregir.

> Nota para el implementador: los campos agregados a `ObjectiveDTO` son opcionales de consumir; `ObjectiveManager` (A) arma su propio tipo `Obj` local y no rompe. Si algún literal `ObjectiveDTO` queda incompleto, completarlo con `goalId`/`goalName`.

- [ ] **Step 6: Commit**

```bash
git add src/server/queries-reports.ts
git commit -m "feat(goals): queries listGoalsForStudent/listObjectivesForStudent/listGoalMembership + goalId en ObjectiveDTO"
```

---

## Task 5: `GoalManager` en el perfil del estudiante

**Files:**
- Create: `src/app/(app)/students/[id]/_components/goal-manager.tsx`
- Modify: `src/app/(app)/students/[id]/page.tsx`

- [ ] **Step 1: Crear el componente cliente `goal-manager.tsx`**

Patrón: `src/app/(app)/reports/_components/objective-manager.tsx` (mismo estilo de `mutate()`, estados, botones ↑↓). Recibe los LTGs y TODOS los STOs del estudiante; deriva estado/progreso con los helpers puros.

```tsx
"use client";

import * as React from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mutate } from "@/lib/offline-client";
import { deriveStudentObjectiveStates, goalProgress, type ObjectiveState } from "@/lib/reports/objectives";
import type { GoalDTO, StudentObjectiveDTO } from "@/server/queries-reports";
import {
  createGoal, updateGoal, deleteGoal, setGoalMode, reorderGoals,
  assignObjectiveToGoal, unassignObjective, markGoalMastered,
} from "@/server/goals";

type Mode = "sequential" | "parallel";
type GoalForm = { id: string | null; name: string; description: string; targetDate: string; mode: Mode };
const emptyGoal: Omit<GoalForm, "id"> = { name: "", description: "", targetDate: "", mode: "parallel" };
const todayISO = () => new Date().toISOString().slice(0, 10);

export function GoalManager({
  studentId, goals, objectives,
}: { studentId: string; goals: GoalDTO[]; objectives: StudentObjectiveDTO[] }) {
  const [form, setForm] = React.useState<GoalForm>({ id: null, ...emptyGoal });
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Estados derivados goal-first (para mostrar activo/pendiente/dominado por STO).
  const methodModes: Record<string, Mode> = {}; // los sueltos no se muestran acá; vacío basta
  const goalModes: Record<string, Mode> = Object.fromEntries(goals.map((g) => [g.id, g.mode]));
  const states = deriveStudentObjectiveStates(objectives, methodModes, goalModes);
  const stateById = new Map(states.map((s) => [s.id, s.state as ObjectiveState]));

  async function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setPending(true); setError(null);
    const res = await mutate(fn);
    setPending(false);
    if (!res.ok) setError(res.error ?? "Error");
    return res.ok;
  }

  async function saveGoal() {
    const payload = { name: form.name, description: form.description, targetDate: form.targetDate };
    const ok = form.id
      ? await run(() => updateGoal(form.id!, payload))
      : await run(() => createGoal({ studentId, mode: form.mode, ...payload }));
    if (ok) { setForm({ id: null, ...emptyGoal }); setOpen(false); }
  }

  const goalObjectives = (g: GoalDTO) =>
    g.objectiveIds.map((id) => objectives.find((o) => o.id === id)).filter(Boolean) as StudentObjectiveDTO[];

  return (
    <div className="space-y-4">
      {goals.map((g, gi) => {
        const members = goalObjectives(g);
        const prog = goalProgress(members, g.masteredAt);
        return (
          <div key={g.id} className="rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-medium">
                  {g.name}
                  {g.masteredAt ? <span className="ml-2 text-xs text-emerald-600">✓ dominado {g.masteredAt}</span> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {prog.mastered}/{prog.total} STOs dominados{g.targetDate ? ` · meta ${g.targetDate}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" aria-label="Subir" disabled={gi === 0}
                  onClick={() => run(() => reorderGoals(studentId, move(goals.map((x) => x.id), gi, -1)))}><ArrowUp className="h-4 w-4" /></button>
                <button type="button" aria-label="Bajar" disabled={gi === goals.length - 1}
                  onClick={() => run(() => reorderGoals(studentId, move(goals.map((x) => x.id), gi, 1)))}><ArrowDown className="h-4 w-4" /></button>
                <button type="button" aria-label="Editar"
                  onClick={() => { setForm({ id: g.id, name: g.name, description: g.description ?? "", targetDate: g.targetDate ?? "", mode: g.mode }); setOpen(true); }}><Pencil className="h-4 w-4" /></button>
                <button type="button" aria-label="Borrar" className="hover:text-destructive"
                  onClick={() => run(() => deleteGoal(g.id))}><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-7"
                onClick={() => run(() => setGoalMode(g.id, g.mode === "sequential" ? "parallel" : "sequential"))}>
                Modo: {g.mode === "sequential" ? "Secuencial" : "Paralelo"}
              </Button>
              {prog.suggestMastered && (
                <Button size="sm" className="h-7" onClick={() => run(() => markGoalMastered(g.id, todayISO()))}>
                  <Check className="h-3 w-3" /> Marcar LTG dominado
                </Button>
              )}
            </div>

            {/* Asignar/desasignar STOs del estudiante */}
            <ul className="mt-2 space-y-1">
              {objectives.map((o) => {
                const inThisGoal = o.goalId === g.id;
                const inOther = o.goalId != null && o.goalId !== g.id;
                return (
                  <li key={o.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={inThisGoal} disabled={inOther || pending}
                      onChange={() => run(() => inThisGoal ? unassignObjective(o.id) : assignObjectiveToGoal(o.id, g.id))} />
                    <span className={inOther ? "text-muted-foreground line-through" : ""}>
                      {o.behaviorName} · {o.name}
                      {inThisGoal ? ` · ${stateById.get(o.id) ?? ""}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      {!open && (
        <Button variant="outline" size="sm" onClick={() => { setForm({ id: null, ...emptyGoal }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> Nuevo objetivo de largo plazo
        </Button>
      )}

      {open && (
        <div className="space-y-2 rounded-lg border border-dashed p-3">
          <Input placeholder="Nombre (ej. Comunicación funcional)" value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input placeholder="Descripción (opcional)" value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex items-center gap-2">
            <Input type="date" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} className="w-40" />
            {!form.id && (
              <Button variant="outline" size="sm" onClick={() => setForm({ ...form, mode: form.mode === "sequential" ? "parallel" : "sequential" })}>
                Modo: {form.mode === "sequential" ? "Secuencial" : "Paralelo"}
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={saveGoal} disabled={pending || !form.name}>{pending ? "Guardando…" : "Guardar"}</Button>
            <Button variant="ghost" size="sm" onClick={() => { setForm({ id: null, ...emptyGoal }); setOpen(false); }}>Cancelar</Button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

// Mueve el elemento idx en la dirección dada (-1 arriba / +1 abajo) y devuelve el nuevo orden de ids.
function move(ids: string[], idx: number, dir: -1 | 1): string[] {
  const next = [...ids];
  const j = idx + dir;
  if (j < 0 || j >= next.length) return next;
  [next[idx], next[j]] = [next[j], next[idx]];
  return next;
}
```

> Nota: `deriveStudentObjectiveStates` y `goalProgress` son funciones puras exportadas de `@/lib/reports/objectives` → se pueden importar en el cliente. El reorder de STOs dentro del LTG (goalOrder) se deja para una iteración futura; v1 usa el orden de asignación (los botones ↑↓ del LTG completo sí entran).

- [ ] **Step 2: Montar el `GoalManager` en el perfil** (`src/app/(app)/students/[id]/page.tsx`)

Agregar los imports arriba:
```tsx
import { listGoalsForStudent, listObjectivesForStudent } from "@/server/queries-reports";
import { GoalManager } from "./_components/goal-manager";
```

Después de obtener `student` (tras el `requireOrganization()` y el fetch del estudiante), cargar los datos:
```tsx
  const [goals, studentObjectives] = await Promise.all([
    listGoalsForStudent(organization.id, student.id),
    listObjectivesForStudent(organization.id, student.id),
  ]);
```

Y agregar una Card nueva en el JSX (p. ej. después de la Card "Métodos de medición"):
```tsx
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Objetivos de largo plazo</CardTitle>
            <CardDescription>Metas que agrupan objetivos de corto plazo de distintas conductas.</CardDescription>
          </CardHeader>
          <CardContent>
            <GoalManager studentId={student.id} goals={goals} objectives={studentObjectives} />
          </CardContent>
        </Card>
```

- [ ] **Step 3: Typecheck + build**

Run: `npx tsc --noEmit` (sin errores en los archivos de esta tarea)

- [ ] **Step 4: Commit**

```bash
git add "src/app/(app)/students/[id]/_components/goal-manager.tsx" "src/app/(app)/students/[id]/page.tsx"
git commit -m "feat(goals): GoalManager en el perfil (crear/asignar/progreso/dominado)"
```

---

## Task 6: Override del LTG en Reportes → Por método + badge

**Files:**
- Modify: `src/app/(app)/reports/page.tsx`
- Modify: `src/app/(app)/reports/_components/objective-progress.tsx` (badge opcional)

- [ ] **Step 1: Cargar la membresía de los goals referenciados y derivar goal-first**

En `src/app/(app)/reports/page.tsx`:

1. Importar lo necesario:
```tsx
import { loadReportData, listPhasesForMethods, listObjectivesForMethods, listGoalMembership, type ReportFilters } from "@/server/queries-reports";
import { deriveStudentObjectiveStates } from "@/lib/reports/objectives";
```
(mantener el import existente de `deriveObjectiveStates` si se sigue usando, o reemplazarlo.)

2. Tras obtener `objectivesByMethod`, recolectar los goalIds y cargar su membresía + modos:
```tsx
  const goalIds = Array.from(
    new Set(
      Object.values(objectivesByMethod).flatMap((od) =>
        od.objectives.map((o) => o.goalId).filter((x): x is string => x != null),
      ),
    ),
  );
  const goalMembership = await listGoalMembership(organization.id, goalIds);
  const goalModes: Record<string, "sequential" | "parallel"> = Object.fromEntries(
    Object.entries(goalMembership).map(([gid, m]) => [gid, m.mode]),
  );
  // Estado de los STOs de cada goal (completo, independiente del filtro de métodos).
  const goalStateById = new Map<string, "pending" | "active" | "mastered">();
  for (const [gid, m] of Object.entries(goalMembership)) {
    const derived = deriveStudentObjectiveStates(
      m.objectives.map((o) => ({ id: o.id, behaviorMethodId: "", goalId: gid, order: 0, goalOrder: o.goalOrder, masteredAt: o.masteredAt })),
      {},
      goalModes,
    );
    for (const d of derived) goalStateById.set(d.id, d.state);
  }
```

3. Crear un helper local que, dada la lista de objetivos de un método (`od`), devuelva sus estados respetando el override del LTG (los de un goal toman `goalStateById`, los sueltos se derivan por el método como antes):
```tsx
  function statesForMethod(od: { mode: "sequential" | "parallel"; objectives: typeof objectivesByMethod[string]["objectives"] }) {
    const loose = od.objectives.filter((o) => o.goalId == null);
    const looseStates = deriveObjectiveStates(loose, od.mode);
    const looseById = new Map(looseStates.map((s) => [s.id, s.state]));
    return od.objectives.map((o) => ({
      ...o,
      state: o.goalId != null ? (goalStateById.get(o.id) ?? "active") : (looseById.get(o.id) ?? "active"),
    }));
  }
```

- [ ] **Step 2: Usar `statesForMethod` en los tres bloques de tarjetas del `MethodTab`**

Reemplazar las tres ocurrencias de:
```tsx
              const states = deriveObjectiveStates(od.objectives, od.mode);
```
por:
```tsx
              const states = statesForMethod(od);
```
(`statesForMethod` debe estar en el scope del `MethodTab`; pasarlo como prop desde el server component, o mover la derivación a donde se arma `od`. Lo más simple: construir, en el server component, un `statesByMethod: Record<methodId, StateObj[]>` y pasarlo al `MethodTab` junto con `objectivesByMethod`.)

> Recomendación de implementación (para no pasar funciones a un client/sub-render): en el server component, precomputar
> ```tsx
> const statesByMethod: Record<string, ReturnType<typeof statesForMethod>> = {};
> for (const [mid, od] of Object.entries(objectivesByMethod)) statesByMethod[mid] = statesForMethod(od);
> ```
> y en `MethodTab` usar `const states = statesByMethod[s.behaviorMethodId] ?? [];` en vez de derivar. Pasar `statesByMethod` como prop del `MethodTab`.

- [ ] **Step 3: Badge "LTG" en `ObjectiveProgress`**

En `src/app/(app)/reports/_components/objective-progress.tsx`, el tipo de cada objetivo ya puede incluir `goalName`. Donde se renderiza el nombre del STO activo, agregar:
```tsx
{o.goalName ? <span className="ml-1 rounded bg-muted px-1 text-[10px] text-muted-foreground">LTG: {o.goalName}</span> : null}
```
Y en los `.map(...)` de `page.tsx` que arman las props de `ObjectiveProgress`/`TrendChart`, incluir `goalName: o.goalName` (viene de `ObjectiveDTO` extendido en Task 4).

- [ ] **Step 4: Typecheck + build**

Run: `npx tsc --noEmit` (sin errores — acá se resuelven los errores esperados de Task 4)
Run: `npm run build` (compila OK)

- [ ] **Step 5: Commit**

```bash
git add "src/app/(app)/reports/page.tsx" "src/app/(app)/reports/_components/objective-progress.tsx"
git commit -m "feat(goals): override del LTG en Reportes Por método + badge LTG"
```

---

## Task 7: Sección "Objetivos de largo plazo" (resumen) en Reportes

**Files:**
- Create: `src/app/(app)/reports/_components/goal-summary.tsx`
- Modify: `src/app/(app)/reports/page.tsx`

- [ ] **Step 1: Crear `goal-summary.tsx`** (server-friendly, solo lectura)

```tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { GoalDTO } from "@/server/queries-reports";
import { goalProgress } from "@/lib/reports/objectives";

export function GoalSummary({
  goals, masteredByObjectiveId,
}: {
  goals: GoalDTO[];
  // masteredAt (string|null) de cada STO, indexado por su id, para calcular progreso
  masteredByObjectiveId: Record<string, string | null>;
}) {
  if (goals.length === 0) return null;
  return (
    <Card className="mb-6">
      <CardHeader><CardTitle className="text-base">Objetivos de largo plazo</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        {goals.map((g) => {
          const members = g.objectiveIds.map((id) => ({ masteredAt: masteredByObjectiveId[id] ?? null }));
          const prog = goalProgress(members, g.masteredAt);
          const pct = prog.total ? Math.round((prog.mastered / prog.total) * 100) : 0;
          return (
            <div key={g.id} className="text-sm">
              <div className="flex justify-between">
                <span>{g.name}{g.masteredAt ? " ✓" : ""}</span>
                <span className="text-muted-foreground">{prog.mastered}/{prog.total}{g.targetDate ? ` · meta ${g.targetDate}` : ""}</span>
              </div>
              <div className="mt-1 h-1.5 w-full rounded bg-muted">
                <div className="h-1.5 rounded bg-foreground/60" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
```

> Ajustar la firma al uso real: `masteredByObjectiveId` se arma en `page.tsx` a partir de `listObjectivesForStudent` (o de los objetivos ya cargados). Corregir el nombre del prop si difiere (una sola fuente).

- [ ] **Step 2: Mostrarlo en la vista "Por estudiante" cuando hay un estudiante filtrado**

En `page.tsx`, cuando `filters.studentId` está seteado, cargar:
```tsx
  const studentGoals = filters.studentId ? await listGoalsForStudent(organization.id, filters.studentId) : [];
  const studentObjs = filters.studentId ? await listObjectivesForStudent(organization.id, filters.studentId) : [];
  const masteredByObjectiveId = Object.fromEntries(studentObjs.map((o) => [o.id, o.masteredAt]));
```
y renderizar `<GoalSummary goals={studentGoals} masteredByObjectiveId={masteredByObjectiveId} />` en el tope de la pestaña correspondiente. (Importar `GoalSummary` y las queries.)

- [ ] **Step 3: Typecheck + build + commit**

Run: `npx tsc --noEmit` && `npm run build`
```bash
git add "src/app/(app)/reports/_components/goal-summary.tsx" "src/app/(app)/reports/page.tsx"
git commit -m "feat(goals): sección resumen de LTG en Reportes"
```

---

## Task 8: Verificación manual (Playwright, sin commit)

**Files:** ninguno (verificación).

- [ ] **Step 1: Build + servir local**

Run:
```bash
npm run build && (npx next start -p 3100 &) && sleep 8
```

- [ ] **Step 2: Flujo end-to-end** (WebKit, demo@databa.app / demo1234, bloqueando SW)

1. Login. Ir a un estudiante **con ≥2 métodos que tengan STOs** (crear STOs en la edición de 2 métodos si hace falta; ver A).
2. En el perfil → "Objetivos de largo plazo": crear un LTG (nombre + fecha, modo **Secuencial**).
3. Asignar al LTG **un STO de cada una de las 2 conductas** (checkboxes). Verificar que aparecen y que el progreso dice "0/2".
4. Verificar la secuenciación: el primer STO (goalOrder 0) figura `active` y el segundo `pending`.
5. En la edición del método del primer STO, marcarlo dominado (flujo de A) o desde Reportes "Marcar dominado". Volver al perfil: el progreso pasa a "1/2" y el segundo STO ahora figura `active` (override del LTG, cross-método).
6. Dominar el segundo → el perfil sugiere "Marcar LTG dominado" → confirmar → el LTG muestra ✓ con la fecha de hoy.
7. Ir a `/reports?tab=method` filtrando ese estudiante: los STOs del LTG muestran el badge "LTG: ‹nombre›"; la sección "Objetivos de largo plazo" lista el LTG con su progreso.
8. Screenshot a `/tmp/goals.png`.

- [ ] **Step 3: Correr toda la suite**

Run: `npm test`
Expected: todo verde (incluye `tests/goals.test.ts`, `tests/goals-actions.test.ts`).

---

## Edge cases cubiertos (verificar en review)
- Borrar un LTG → `goalId` SetNull en sus STOs (vuelven al modo del método). (FK en Task 1.)
- LTG con 0 STOs → `goalProgress` 0/0, sin activo, no sugiere dominado. (Task 2.)
- Reasignar un STO a otro LTG → `goalOrder = max+1` del nuevo goal. (Task 3 `assignObjectiveToGoal`.)
- Asignación cruzada entre estudiantes rechazada. (Task 3 + test.)
- Un STO solo en un LTG (checkbox deshabilitado si ya está en otro). (Task 5.)
- Override correcto aunque el filtro de Reportes oculte métodos del goal (membresía completa vía `listGoalMembership`). (Task 4/6.)

## Out of scope (no implementar)
Plantillas de metas; metas multi-estudiante; reorder de STOs dentro del LTG (goalOrder editable en UI — v2); notificaciones; gráfico dedicado del LTG.
