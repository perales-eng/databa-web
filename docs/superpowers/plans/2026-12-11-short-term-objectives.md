# Objetivos de corto plazo (A) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Objetivos de corto plazo (STO) por conducta, con criterio de dominio auto-evaluado (≥/≤ valor en N sesiones), modo secuencial o paralelo, sugerir-y-confirmar dominio, y líneas de meta / marca de dominio en el gráfico de Reportes.

**Architecture:** Tabla `Objective` ligada a `BehaviorMethod` (+ `goalId` nullable, gancho para B). Helpers puros evalúan el criterio y derivan el estado (activo/pendiente/dominado) sobre la MISMA tendencia que ya calculan los charts. Server actions CRUD con scoping por organización. ABM en la edición del método; ver/confirmar en Reportes → Por método (reutiliza `TrendChart` y el patrón de `PhaseManager`/`mutate()`).

**Tech Stack:** Next.js 16 (RSC, server actions), Prisma + Postgres (Neon sa-east-1), recharts, Zod, vitest.

**Spec:** `docs/superpowers/specs/2026-12-11-short-term-objectives-design.md`

**Pre-requisito:** Postgres local (Docker `databa-postgres`, puerto 5433, DB `databa_dev`) corriendo para migraciones. Verificar con `docker ps | grep databa-postgres`; si no, `docker start databa-postgres`.

**Patrones a imitar (feature de fases, ya mergeada):** `src/server/phases.ts`, `tests/phases-actions.test.ts`, `listPhasesForMethods` en `src/server/queries-reports.ts`, `src/lib/reports/phases.ts` (`phaseAnchorDate`), `PhaseManager`, el uso de `mutate()` para refrescar.

---

## File Structure

- `prisma/schema.prisma` — `Objective` + enum `ObjectiveDirection` + `objectivesMode`/relación en `BehaviorMethod` (modify).
- `src/lib/reports/objectives.ts` — helpers puros `evaluateMastery`, `deriveObjectiveStates` (create).
- `tests/objectives.test.ts` — tests de los helpers (create).
- `src/server/objectives.ts` — server actions CRUD/reorder/mode/mastered (create).
- `tests/objectives-actions.test.ts` — tests de los server actions (create).
- `src/server/queries-reports.ts` — `listObjectivesForMethods` (modify).
- `src/app/(app)/reports/_components/trend-chart.tsx` — prop `objectives` (modify).
- `src/app/(app)/reports/_components/objective-manager.tsx` — ABM cliente (create).
- `src/app/(app)/reports/_components/objective-progress.tsx` — progreso + confirmar dominio (create).
- `src/app/(app)/students/[id]/behaviors/[bmId]/edit/page.tsx` — montar ObjectiveManager (modify).
- `src/app/(app)/reports/page.tsx` — cargar objetivos + render en Por método (modify).

---

## Task 1: Modelo `Objective` + enum + `objectivesMode` + migración

**Files:** Modify `prisma/schema.prisma`.

- [ ] **Step 1: En `model BehaviorMethod`, agregar la relación y el campo de modo** (junto a las otras relaciones, p.ej. tras `phases Phase[]`):

```prisma
  objectives        Objective[]
  objectivesMode    String                @default("parallel") // "sequential" | "parallel"
```

- [ ] **Step 2: Agregar el enum y el modelo** (cerca de los otros modelos/enums):

```prisma
enum ObjectiveDirection {
  GTE
  LTE
}

model Objective {
  id                  String             @id @default(cuid())
  behaviorMethodId    String
  goalId              String?            // gancho para B (en A siempre null)
  name                String
  description         String?
  direction           ObjectiveDirection
  targetValue         Float
  consecutiveSessions Int                @default(3)
  order               Int                @default(0)
  masteredAt          DateTime?
  createdAt           DateTime           @default(now())
  updatedAt           DateTime           @updatedAt

  behaviorMethod BehaviorMethod @relation(fields: [behaviorMethodId], references: [id], onDelete: Cascade)

  @@index([behaviorMethodId])
}
```

- [ ] **Step 3: Crear y aplicar la migración**

Run: `npx prisma migrate dev --name add_objective`
Expected: crea `prisma/migrations/<ts>_add_objective/migration.sql`, la aplica a `databa_dev`, regenera el client. Sin errores.

- [ ] **Step 4: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "$(printf 'feat(objectives): modelo Objective + modo + migración\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

## Task 2: Helper `evaluateMastery` (TDD)

**Files:** Create `src/lib/reports/objectives.ts`; Test `tests/objectives.test.ts`.

- [ ] **Step 1: Escribir el test que falla** (`tests/objectives.test.ts`)

```ts
import { describe, it, expect } from "vitest";
import { evaluateMastery } from "@/lib/reports/objectives";

const pts = (vals: number[]) => vals.map((v, i) => ({ date: `2026-05-0${i + 1}`, value: v }));

describe("evaluateMastery", () => {
  it("GTE: racha final que alcanza N → met con metAtDate del último punto", () => {
    const r = evaluateMastery(pts([50, 80, 85, 90]), "GTE", 80, 3);
    expect(r).toEqual({ met: true, streak: 3, metAtDate: "2026-05-04" });
  });
  it("GTE: racha final insuficiente → no met", () => {
    const r = evaluateMastery(pts([80, 85, 70]), "GTE", 80, 3);
    expect(r.met).toBe(false);
    expect(r.streak).toBe(0);
    expect(r.metAtDate).toBeNull();
  });
  it("LTE: reducción por debajo del umbral", () => {
    const r = evaluateMastery(pts([5, 2, 1, 0]), "LTE", 2, 3);
    expect(r.met).toBe(true);
    expect(r.streak).toBe(3);
  });
  it("menos puntos que N → no met", () => {
    expect(evaluateMastery(pts([90, 90]), "GTE", 80, 3)).toEqual({ met: false, streak: 2, metAtDate: null });
  });
  it("vacío → no met", () => {
    expect(evaluateMastery([], "GTE", 80, 3)).toEqual({ met: false, streak: 0, metAtDate: null });
  });
});
```

- [ ] **Step 2: Correr para ver que falla**

Run: `npx vitest run tests/objectives.test.ts`
Expected: FAIL (módulo/función no existe).

- [ ] **Step 3: Implementar en `src/lib/reports/objectives.ts`**

```ts
export type ObjectiveDir = "GTE" | "LTE";

/**
 * Evalúa el criterio de dominio sobre la racha FINAL de puntos consecutivos que
 * cumplen (desde el más reciente hacia atrás). `met` = racha >= n. `metAtDate` =
 * fecha del punto más reciente cuando met (donde va la marca de dominio).
 * Los puntos vienen ordenados asc por fecha (como las tendencias).
 */
export function evaluateMastery(
  points: { date: string; value: number }[],
  direction: ObjectiveDir,
  targetValue: number,
  n: number,
): { met: boolean; streak: number; metAtDate: string | null } {
  const ok = (v: number) => (direction === "GTE" ? v >= targetValue : v <= targetValue);
  let streak = 0;
  for (let i = points.length - 1; i >= 0; i--) {
    if (ok(points[i].value)) streak++;
    else break;
  }
  const met = n > 0 && streak >= n;
  return { met, streak, metAtDate: met ? points[points.length - 1].date : null };
}
```

- [ ] **Step 4: Correr para ver que pasa**

Run: `npx vitest run tests/objectives.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/reports/objectives.ts tests/objectives.test.ts
git commit -m "$(printf 'feat(objectives): helper evaluateMastery con tests\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

## Task 3: Helper `deriveObjectiveStates` (TDD)

**Files:** Modify `src/lib/reports/objectives.ts`; Modify `tests/objectives.test.ts`.

- [ ] **Step 1: Agregar los tests que fallan** (al final de `tests/objectives.test.ts`)

```ts
import { deriveObjectiveStates } from "@/lib/reports/objectives";

const obj = (id: string, order: number, masteredAt: string | null) => ({ id, order, masteredAt });

describe("deriveObjectiveStates", () => {
  it("paralelo: no-dominados activos, dominados mastered", () => {
    const r = deriveObjectiveStates([obj("a", 0, null), obj("b", 1, "2026-05-01")], "parallel");
    expect(r.map((o) => o.state)).toEqual(["active", "mastered"]);
  });
  it("secuencial: solo el primer no-dominado activo, resto pendiente", () => {
    const r = deriveObjectiveStates([obj("a", 0, null), obj("b", 1, null), obj("c", 2, null)], "sequential");
    expect(r.map((o) => o.state)).toEqual(["active", "pending", "pending"]);
  });
  it("secuencial: salta los dominados y activa el siguiente no-dominado", () => {
    const r = deriveObjectiveStates([obj("a", 0, "2026-05-01"), obj("b", 1, null), obj("c", 2, null)], "sequential");
    expect(r.map((o) => o.state)).toEqual(["mastered", "active", "pending"]);
  });
  it("ordena por `order` antes de derivar", () => {
    const r = deriveObjectiveStates([obj("b", 1, null), obj("a", 0, null)], "sequential");
    expect(r.map((o) => o.id)).toEqual(["a", "b"]);
    expect(r.map((o) => o.state)).toEqual(["active", "pending"]);
  });
});
```

- [ ] **Step 2: Correr para ver que falla**

Run: `npx vitest run tests/objectives.test.ts`
Expected: FAIL (`deriveObjectiveStates` no existe).

- [ ] **Step 3: Agregar la implementación a `src/lib/reports/objectives.ts`**

```ts
export type ObjectiveState = "pending" | "active" | "mastered";

/**
 * Deriva el estado de cada objetivo (sin almacenarlo). Dominado = masteredAt set.
 * En "parallel" todos los no-dominados están activos. En "sequential" solo el de
 * menor `order` no-dominado está activo; el resto pendiente. Ordena por `order`.
 */
export function deriveObjectiveStates<T extends { order: number; masteredAt: string | null }>(
  objectives: T[],
  mode: "sequential" | "parallel",
): (T & { state: ObjectiveState })[] {
  const sorted = [...objectives].sort((a, b) => a.order - b.order);
  let activeAssigned = false;
  return sorted.map((o) => {
    if (o.masteredAt) return { ...o, state: "mastered" as const };
    if (mode === "parallel") return { ...o, state: "active" as const };
    if (!activeAssigned) {
      activeAssigned = true;
      return { ...o, state: "active" as const };
    }
    return { ...o, state: "pending" as const };
  });
}
```

- [ ] **Step 4: Correr para ver que pasa**

Run: `npx vitest run tests/objectives.test.ts`
Expected: PASS (9 tests total).

- [ ] **Step 5: Commit**

```bash
git add src/lib/reports/objectives.ts tests/objectives.test.ts
git commit -m "$(printf 'feat(objectives): helper deriveObjectiveStates con tests\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

## Task 4: Server actions CRUD (TDD)

**Files:** Create `src/server/objectives.ts`; Test `tests/objectives-actions.test.ts`.

- [ ] **Step 1: Escribir los tests que fallan** (`tests/objectives-actions.test.ts`)

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const m = {
    behaviorMethod: { findFirst: vi.fn() },
    objective: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), aggregate: vi.fn(), updateMany: vi.fn() },
  };
  return { mockDb: m };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth-helpers", () => ({
  requireOrganization: vi.fn(async () => ({ user: { id: "u1" }, organization: { id: "org-1" }, role: "OWNER" })),
}));

import { createObjective, markObjectiveMastered, deleteObjective } from "@/server/objectives";

beforeEach(() => vi.clearAllMocks());

describe("createObjective", () => {
  it("crea si el método es de la org (order = max+1)", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({ id: "bm-1" });
    mockDb.objective.aggregate.mockResolvedValueOnce({ _max: { order: 2 } });
    mockDb.objective.create.mockResolvedValueOnce({ id: "ob-1" });
    const res = await createObjective({ behaviorMethodId: "bm-1", name: "80% tacto", direction: "GTE", targetValue: 80, consecutiveSessions: 3 });
    expect(res).toEqual({ ok: true, id: "ob-1" });
    expect(mockDb.objective.create).toHaveBeenCalledWith({
      data: { behaviorMethodId: "bm-1", name: "80% tacto", description: null, direction: "GTE", targetValue: 80, consecutiveSessions: 3, order: 3 },
    });
  });
  it("rechaza si el método no es de la org", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce(null);
    const res = await createObjective({ behaviorMethodId: "x", name: "n", direction: "GTE", targetValue: 80, consecutiveSessions: 3 });
    expect(res).toEqual({ ok: false, error: "Método no encontrado" });
    expect(mockDb.objective.create).not.toHaveBeenCalled();
  });
  it("rechaza nombre vacío", async () => {
    const res = await createObjective({ behaviorMethodId: "bm-1", name: "  ", direction: "GTE", targetValue: 80, consecutiveSessions: 3 });
    expect(res.ok).toBe(false);
  });
});

describe("markObjectiveMastered", () => {
  it("marca dominado si el objetivo es de la org", async () => {
    mockDb.objective.findFirst.mockResolvedValueOnce({ id: "ob-1" });
    mockDb.objective.update.mockResolvedValueOnce({ id: "ob-1" });
    const res = await markObjectiveMastered("ob-1", "2026-05-20");
    expect(res).toEqual({ ok: true });
    expect(mockDb.objective.findFirst).toHaveBeenCalledWith({ where: { id: "ob-1", behaviorMethod: { organizationId: "org-1" } } });
    expect(mockDb.objective.update).toHaveBeenCalledWith({ where: { id: "ob-1" }, data: { masteredAt: new Date("2026-05-20T00:00:00.000Z") } });
  });
  it("rechaza si no es de la org", async () => {
    mockDb.objective.findFirst.mockResolvedValueOnce(null);
    const res = await markObjectiveMastered("x", "2026-05-20");
    expect(res).toEqual({ ok: false, error: "Objetivo no encontrado" });
    expect(mockDb.objective.update).not.toHaveBeenCalled();
  });
});

describe("deleteObjective", () => {
  it("borra si es de la org", async () => {
    mockDb.objective.findFirst.mockResolvedValueOnce({ id: "ob-1" });
    mockDb.objective.delete.mockResolvedValueOnce({ id: "ob-1" });
    const res = await deleteObjective("ob-1");
    expect(res).toEqual({ ok: true });
    expect(mockDb.objective.delete).toHaveBeenCalledWith({ where: { id: "ob-1" } });
  });
});
```

- [ ] **Step 2: Correr para ver que falla**

Run: `npx vitest run tests/objectives-actions.test.ts`
Expected: FAIL (módulo `@/server/objectives` no existe).

- [ ] **Step 3: Implementar `src/server/objectives.ts`**

```ts
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/auth-helpers";

export type ObjResult = { ok: true; id: string } | { ok: false; error: string };
export type ObjOkResult = { ok: true } | { ok: false; error: string };

const bodySchema = z.object({
  name: z.string().trim().min(1, "El nombre es requerido").max(80),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  direction: z.enum(["GTE", "LTE"]),
  targetValue: z.coerce.number().finite(),
  consecutiveSessions: z.coerce.number().int().min(1).max(20),
});

async function ownsMethod(organizationId: string, behaviorMethodId: string) {
  return db.behaviorMethod.findFirst({ where: { id: behaviorMethodId, organizationId } });
}
async function ownsObjective(organizationId: string, id: string) {
  return db.objective.findFirst({ where: { id, behaviorMethod: { organizationId } } });
}
function toDate(d: string): Date {
  return new Date(`${d}T00:00:00.000Z`);
}

export async function createObjective(input: {
  behaviorMethodId: string;
  name: string;
  description?: string;
  direction: "GTE" | "LTE";
  targetValue: number;
  consecutiveSessions: number;
}): Promise<ObjResult> {
  const { organization } = await requireOrganization();
  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (!(await ownsMethod(organization.id, input.behaviorMethodId))) return { ok: false, error: "Método no encontrado" };

  const max = await db.objective.aggregate({ where: { behaviorMethodId: input.behaviorMethodId }, _max: { order: true } });
  const obj = await db.objective.create({
    data: {
      behaviorMethodId: input.behaviorMethodId,
      name: parsed.data.name,
      description: parsed.data.description ? parsed.data.description : null,
      direction: parsed.data.direction,
      targetValue: parsed.data.targetValue,
      consecutiveSessions: parsed.data.consecutiveSessions,
      order: (max._max.order ?? -1) + 1,
    },
  });
  revalidatePath("/reports");
  return { ok: true, id: obj.id };
}

export async function updateObjective(
  id: string,
  input: { name: string; description?: string; direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number },
): Promise<ObjOkResult> {
  const { organization } = await requireOrganization();
  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (!(await ownsObjective(organization.id, id))) return { ok: false, error: "Objetivo no encontrado" };
  await db.objective.update({
    where: { id },
    data: {
      name: parsed.data.name,
      description: parsed.data.description ? parsed.data.description : null,
      direction: parsed.data.direction,
      targetValue: parsed.data.targetValue,
      consecutiveSessions: parsed.data.consecutiveSessions,
    },
  });
  revalidatePath("/reports");
  return { ok: true };
}

export async function deleteObjective(id: string): Promise<ObjOkResult> {
  const { organization } = await requireOrganization();
  if (!(await ownsObjective(organization.id, id))) return { ok: false, error: "Objetivo no encontrado" };
  await db.objective.delete({ where: { id } });
  revalidatePath("/reports");
  return { ok: true };
}

export async function markObjectiveMastered(id: string, masteredDate: string): Promise<ObjOkResult> {
  const { organization } = await requireOrganization();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(masteredDate)) return { ok: false, error: "Fecha inválida" };
  if (!(await ownsObjective(organization.id, id))) return { ok: false, error: "Objetivo no encontrado" };
  await db.objective.update({ where: { id }, data: { masteredAt: toDate(masteredDate) } });
  revalidatePath("/reports");
  return { ok: true };
}

export async function setObjectivesMode(behaviorMethodId: string, mode: "sequential" | "parallel"): Promise<ObjOkResult> {
  const { organization } = await requireOrganization();
  if (mode !== "sequential" && mode !== "parallel") return { ok: false, error: "Modo inválido" };
  if (!(await ownsMethod(organization.id, behaviorMethodId))) return { ok: false, error: "Método no encontrado" };
  await db.behaviorMethod.update({ where: { id: behaviorMethodId }, data: { objectivesMode: mode } });
  revalidatePath("/reports");
  return { ok: true };
}

export async function reorderObjectives(behaviorMethodId: string, orderedIds: string[]): Promise<ObjOkResult> {
  const { organization } = await requireOrganization();
  if (!(await ownsMethod(organization.id, behaviorMethodId))) return { ok: false, error: "Método no encontrado" };
  await db.$transaction(
    orderedIds.map((id, i) =>
      db.objective.updateMany({ where: { id, behaviorMethodId }, data: { order: i } }),
    ),
  );
  revalidatePath("/reports");
  return { ok: true };
}
```

> Nota: el test mockea `db.$transaction`? No lo usa (sólo testea create/mastered/delete). `reorderObjectives`/`setObjectivesMode`/`updateObjective` se verifican en la prueba manual (Task 9). Si querés cubrirlos con unit test, agregá `$transaction: vi.fn(async (ops) => Promise.all(ops))` al mockDb.

- [ ] **Step 4: Correr para ver que pasa + tipos**

Run: `npx vitest run tests/objectives-actions.test.ts && npx tsc --noEmit`
Expected: PASS (6 tests) y tsc limpio.

- [ ] **Step 5: Commit**

```bash
git add src/server/objectives.ts tests/objectives-actions.test.ts
git commit -m "$(printf 'feat(objectives): server actions CRUD/reorder/mode/mastered\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

## Task 5: Query `listObjectivesForMethods`

**Files:** Modify `src/server/queries-reports.ts`.

- [ ] **Step 1: Agregar al final de `src/server/queries-reports.ts`**

```ts
export type ObjectiveDTO = {
  id: string; name: string; description: string | null;
  direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number;
  order: number; masteredAt: string | null; // YYYY-MM-DD
};

/**
 * Por cada método dado (de la org): su modo y sus objetivos (order asc).
 * masteredAt se normaliza a YYYY-MM-DD para comparar con las fechas agregadas.
 */
export async function listObjectivesForMethods(
  organizationId: string,
  methodIds: string[],
): Promise<Record<string, { mode: "sequential" | "parallel"; objectives: ObjectiveDTO[] }>> {
  if (methodIds.length === 0) return {};
  const methods = await db.behaviorMethod.findMany({
    where: { id: { in: methodIds }, organizationId },
    select: {
      id: true,
      objectivesMode: true,
      objectives: {
        orderBy: { order: "asc" },
        select: { id: true, name: true, description: true, direction: true, targetValue: true, consecutiveSessions: true, order: true, masteredAt: true },
      },
    },
  });
  const out: Record<string, { mode: "sequential" | "parallel"; objectives: ObjectiveDTO[] }> = {};
  for (const m of methods) {
    out[m.id] = {
      mode: (m.objectivesMode === "sequential" ? "sequential" : "parallel"),
      objectives: m.objectives.map((o) => ({
        id: o.id, name: o.name, description: o.description,
        direction: o.direction, targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions,
        order: o.order, masteredAt: o.masteredAt ? o.masteredAt.toISOString().slice(0, 10) : null,
      })),
    };
  }
  return out;
}
```

- [ ] **Step 2: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/server/queries-reports.ts
git commit -m "$(printf 'feat(objectives): query listObjectivesForMethods\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

## Task 6: `TrendChart` dibuja objetivos (meta + marca de dominio)

**Files:** Modify `src/app/(app)/reports/_components/trend-chart.tsx`.

Contexto: el archivo ya importa `ReferenceLine` y `phaseAnchorDate` (de la feature de fases), ya tiene un prop `phases` y renderiza `<ReferenceLine x=... />` para fases. Leé el archivo primero.

- [ ] **Step 1: Agregar el prop `objectives` al tipo y la firma**

En `TrendChartProps` agregar:
```ts
  objectives?: {
    id: string; name: string; targetValue: number;
    state: "pending" | "active" | "mastered"; masteredAt: string | null;
  }[];
```
Y en la firma: `export function TrendChart({ data, variant = "line", height = 220, yLabel, phases, objectives }: TrendChartProps) {`

- [ ] **Step 2: Calcular las líneas de objetivo** (después del cálculo de `phaseLines`, antes del `return`)

```ts
  const objLines = objectives ?? [];
  const targetLines = objLines.filter((o) => o.state === "active"); // línea horizontal de meta
  const masteredLines = objLines
    .filter((o) => o.state === "mastered" && o.masteredAt)
    .map((o) => ({ ...o, anchor: phaseAnchorDate(dates, o.masteredAt as string) }))
    .filter((o): o is typeof o & { anchor: string } => o.anchor !== null);
```

- [ ] **Step 3: Renderizar dentro del `<Chart>`** (junto a los `phaseLines.map(...)`, antes del bloque Bar/Line)

```tsx
        {targetLines.map((o) => (
          <ReferenceLine
            key={`t-${o.id}`}
            y={o.targetValue}
            stroke="hsl(var(--primary))"
            strokeDasharray="2 4"
            label={{ value: `meta: ${o.targetValue}`, position: "right", fontSize: 9, fill: "hsl(var(--primary))" }}
          />
        ))}
        {masteredLines.map((o) => (
          <ReferenceLine
            key={`m-${o.id}`}
            x={o.anchor}
            stroke="hsl(var(--primary))"
            strokeDasharray="4 4"
            label={{ value: `✓ ${o.name}`, position: "top", fontSize: 10, fill: "hsl(var(--primary))" }}
          />
        ))}
```

- [ ] **Step 4: Verificar tipos** (prop opcional, no rompe callers)

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/\(app\)/reports/_components/trend-chart.tsx
git commit -m "$(printf 'feat(objectives): TrendChart dibuja meta y marca de dominio\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

## Task 7: `ObjectiveManager` (ABM) + montarlo en la edición del método

**Files:** Create `src/app/(app)/reports/_components/objective-manager.tsx`; Modify `src/app/(app)/students/[id]/behaviors/[bmId]/edit/page.tsx`.

- [ ] **Step 1: Crear `objective-manager.tsx`**

```tsx
"use client";

import * as React from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mutate } from "@/lib/offline-client";
import {
  createObjective, updateObjective, deleteObjective, reorderObjectives, setObjectivesMode,
} from "@/server/objectives";

type Obj = {
  id: string; name: string; description: string | null;
  direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number;
  order: number; masteredAt: string | null;
};
type Mode = "sequential" | "parallel";

const empty = { name: "", description: "", direction: "GTE" as const, targetValue: "", consecutiveSessions: "3" };

export function ObjectiveManager({
  behaviorMethodId, objectives, mode,
}: { behaviorMethodId: string; objectives: Obj[]; mode: Mode }) {
  const [form, setForm] = React.useState<{ id: string | null } & typeof empty>({ id: null, ...empty });
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function save() {
    setPending(true); setError(null);
    const payload = {
      name: form.name,
      description: form.description,
      direction: form.direction,
      targetValue: Number(form.targetValue),
      consecutiveSessions: Number(form.consecutiveSessions),
    };
    const res = form.id
      ? await mutate(() => updateObjective(form.id as string, payload))
      : await mutate(() => createObjective({ behaviorMethodId, ...payload }));
    setPending(false);
    if (!res.ok) { setError(res.error); return; }
    setForm({ id: null, ...empty });
  }

  async function remove(id: string) { await mutate(() => deleteObjective(id)); }

  async function move(id: string, dir: -1 | 1) {
    const ids = [...objectives].sort((a, b) => a.order - b.order).map((o) => o.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await mutate(() => reorderObjectives(behaviorMethodId, ids));
  }

  async function toggleMode() {
    await mutate(() => setObjectivesMode(behaviorMethodId, mode === "sequential" ? "parallel" : "sequential"));
  }

  const sorted = [...objectives].sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Objetivos de corto plazo</p>
        <Button variant="outline" size="sm" className="h-7" onClick={toggleMode}>
          Modo: {mode === "sequential" ? "Secuencial" : "Paralelo"}
        </Button>
      </div>

      <ul className="space-y-1">
        {sorted.map((o, idx) => (
          <li key={o.id} className="flex items-center gap-2 rounded border px-2 py-1 text-sm">
            <span className="flex-1 truncate">
              {o.name} · {o.direction === "GTE" ? "≥" : "≤"} {o.targetValue} · {o.consecutiveSessions} sesiones
              {o.masteredAt ? ` · dominado ${o.masteredAt}` : ""}
            </span>
            <button type="button" onClick={() => move(o.id, -1)} disabled={idx === 0} className="disabled:opacity-30" aria-label="Subir"><ArrowUp className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => move(o.id, 1)} disabled={idx === sorted.length - 1} className="disabled:opacity-30" aria-label="Bajar"><ArrowDown className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => setForm({ id: o.id, name: o.name, description: o.description ?? "", direction: o.direction, targetValue: String(o.targetValue), consecutiveSessions: String(o.consecutiveSessions) })} aria-label="Editar"><Pencil className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => remove(o.id)} className="hover:text-destructive" aria-label="Borrar"><Trash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-end gap-2 rounded border border-dashed p-2">
        <Input placeholder="Nombre (ej. 80% tacto)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-8 w-48" />
        <select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value as "GTE" | "LTE" })} className="h-8 rounded-md border px-2 text-sm">
          <option value="GTE">≥ (alcanzar)</option>
          <option value="LTE">≤ (reducir)</option>
        </select>
        <Input type="number" placeholder="valor" value={form.targetValue} onChange={(e) => setForm({ ...form, targetValue: e.target.value })} className="h-8 w-24" />
        <Input type="number" placeholder="sesiones" value={form.consecutiveSessions} onChange={(e) => setForm({ ...form, consecutiveSessions: e.target.value })} className="h-8 w-24" />
        <Button size="sm" className="h-8" onClick={save} disabled={pending || !form.name || form.targetValue === ""}>
          {form.id ? "Guardar" : <><Plus className="h-3.5 w-3.5" /> Agregar</>}
        </Button>
        {form.id && <Button variant="ghost" size="sm" className="h-8" onClick={() => setForm({ id: null, ...empty })}>Cancelar</Button>}
        {error && <p className="w-full text-xs text-destructive">{error}</p>}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Montar en la página de edición del método**

En `src/app/(app)/students/[id]/behaviors/[bmId]/edit/page.tsx`:
- Agregar imports:
```ts
import { listObjectivesForMethods } from "@/server/queries-reports";
import { ObjectiveManager } from "@/app/(app)/reports/_components/objective-manager";
```
- Después de verificar `bm` (`if (!bm) notFound();`), cargar:
```ts
  const objData = (await listObjectivesForMethods(organization.id, [bm.id]))[bm.id] ?? { mode: "parallel" as const, objectives: [] };
```
- Agregar una Card nueva DESPUÉS de la Card del `BehaviorMethodForm` (dentro del `<div className="mx-auto max-w-2xl">`, tras `</Card>`):
```tsx
      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">Objetivos</CardTitle>
          <CardDescription>Metas de corto plazo con criterio de dominio.</CardDescription>
        </CardHeader>
        <CardContent>
          <ObjectiveManager behaviorMethodId={bm.id} objectives={objData.objectives} mode={objData.mode} />
        </CardContent>
      </Card>
```

- [ ] **Step 3: Verificar tipos y lint**

Run: `npx tsc --noEmit && npx eslint "src/app/(app)/reports/_components/objective-manager.tsx" "src/app/(app)/students/[id]/behaviors/[bmId]/edit/page.tsx"`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/app/\(app\)/reports/_components/objective-manager.tsx "src/app/(app)/students/[id]/behaviors/[bmId]/edit/page.tsx"
git commit -m "$(printf 'feat(objectives): ObjectiveManager (ABM) en edición del método\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

## Task 8: Reportes → Por método: progreso + confirmar dominio + líneas

**Files:** Create `src/app/(app)/reports/_components/objective-progress.tsx`; Modify `src/app/(app)/reports/page.tsx`.

- [ ] **Step 1: Crear `objective-progress.tsx`**

```tsx
"use client";

import * as React from "react";
import { mutate } from "@/lib/offline-client";
import { markObjectiveMastered } from "@/server/objectives";
import { evaluateMastery } from "@/lib/reports/objectives";

type Obj = {
  id: string; name: string; direction: "GTE" | "LTE"; targetValue: number;
  consecutiveSessions: number; state: "pending" | "active" | "mastered"; masteredAt: string | null;
};

export function ObjectiveProgress({
  objectives, points,
}: { objectives: Obj[]; points: { date: string; value: number }[] }) {
  if (objectives.length === 0) return null;
  const active = objectives.filter((o) => o.state === "active");
  const mastered = objectives.filter((o) => o.state === "mastered");

  async function confirm(id: string, date: string) {
    await mutate(() => markObjectiveMastered(id, date));
  }

  return (
    <div className="mt-2 space-y-1 border-t pt-2 text-xs">
      {active.map((o) => {
        const { met, streak, metAtDate } = evaluateMastery(points, o.direction, o.targetValue, o.consecutiveSessions);
        return (
          <div key={o.id} className="flex items-center gap-2">
            <span className="flex-1">
              {o.name}: {o.direction === "GTE" ? "≥" : "≤"} {o.targetValue} · {Math.min(streak, o.consecutiveSessions)}/{o.consecutiveSessions} sesiones
            </span>
            {met && metAtDate && (
              <button
                type="button"
                onClick={() => confirm(o.id, metAtDate)}
                className="rounded bg-primary px-2 py-0.5 text-primary-foreground"
              >
                Marcar dominado
              </button>
            )}
          </div>
        );
      })}
      {mastered.map((o) => (
        <div key={o.id} className="text-muted-foreground">✓ {o.name} · dominado {o.masteredAt}</div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Cargar objetivos y pasarlos al `MethodTab`** en `src/app/(app)/reports/page.tsx`

- Import (en la línea de `@/server/queries-reports`, agregar `listObjectivesForMethods`):
```ts
import { loadReportData, listPhasesForMethods, listObjectivesForMethods, type ReportFilters } from "@/server/queries-reports";
```
- Imports de componentes + helper:
```ts
import { ObjectiveProgress } from "./_components/objective-progress";
import { deriveObjectiveStates } from "@/lib/reports/objectives";
```
- Después de `const phasesByMethod = await listPhasesForMethods(...)`:
```ts
  const objectivesByMethod = await listObjectivesForMethods(
    organization.id,
    data.behaviorMethods.map((b) => b.id),
  );
```
- Pasar al `<MethodTab .../>`: agregar `objectivesByMethod={objectivesByMethod}`.
- En la firma/tipo de `MethodTab` agregar:
```ts
  objectivesByMethod: Record<string, { mode: "sequential" | "parallel"; objectives: {
    id: string; name: string; description: string | null; direction: "GTE" | "LTE";
    targetValue: number; consecutiveSessions: number; order: number; masteredAt: string | null;
  }[] }>;
```

- [ ] **Step 3: Renderizar meta + progreso en cada card de `MethodTab`**

En las TRES cards (summary.map con `s.behaviorMethodId`; oppMethods.map con `bm.id`; tempMethods.map con `bm.id`), dentro del `<CardContent>`, calcular los estados y pasarlos al `TrendChart` + `ObjectiveProgress`. Ejemplo para la card de mediciones (`summary.map`):

```tsx
          <CardContent>
            {(() => {
              const od = objectivesByMethod[s.behaviorMethodId] ?? { mode: "parallel" as const, objectives: [] };
              const states = deriveObjectiveStates(od.objectives, od.mode);
              const pts = trendMeasurement(byMethod.get(s.behaviorMethodId) ?? []);
              return (
                <>
                  <TrendChart
                    data={pts}
                    variant="line"
                    height={180}
                    phases={phasesByMethod[s.behaviorMethodId] ?? []}
                    objectives={states.map((o) => ({ id: o.id, name: o.name, targetValue: o.targetValue, state: o.state, masteredAt: o.masteredAt }))}
                  />
                  <PhaseManager behaviorMethodId={s.behaviorMethodId} phases={phasesByMethod[s.behaviorMethodId] ?? []} />
                  <ObjectiveProgress
                    objectives={states.map((o) => ({ id: o.id, name: o.name, direction: o.direction, targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions, state: o.state, masteredAt: o.masteredAt }))}
                    points={pts.map((p) => ({ date: p.date, value: p.value }))}
                  />
                </>
              );
            })()}
          </CardContent>
```

Card de **oportunidades** (`oppMethods.map((bm) => ...)`), su `<CardContent>`:

```tsx
          <CardContent>
            {(() => {
              const od = objectivesByMethod[bm.id] ?? { mode: "parallel" as const, objectives: [] };
              const states = deriveObjectiveStates(od.objectives, od.mode);
              const pts = trendOpportunity(byOppMethod.get(bm.id) ?? []);
              return (
                <>
                  <TrendChart
                    data={pts}
                    variant="line"
                    height={180}
                    yLabel="%"
                    phases={phasesByMethod[bm.id] ?? []}
                    objectives={states.map((o) => ({ id: o.id, name: o.name, targetValue: o.targetValue, state: o.state, masteredAt: o.masteredAt }))}
                  />
                  <PhaseManager behaviorMethodId={bm.id} phases={phasesByMethod[bm.id] ?? []} />
                  <ObjectiveProgress
                    objectives={states.map((o) => ({ id: o.id, name: o.name, direction: o.direction, targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions, state: o.state, masteredAt: o.masteredAt }))}
                    points={pts.map((p) => ({ date: p.date, value: p.value }))}
                  />
                </>
              );
            })()}
          </CardContent>
```

Card de **muestreo temporal** (`tempMethods.map((bm) => ...)`), su `<CardContent>`:

```tsx
          <CardContent>
            {(() => {
              const od = objectivesByMethod[bm.id] ?? { mode: "parallel" as const, objectives: [] };
              const states = deriveObjectiveStates(od.objectives, od.mode);
              const pts = trendTemporal(byTempMethod.get(bm.id) ?? []);
              return (
                <>
                  <TrendChart
                    data={pts}
                    variant="line"
                    height={180}
                    yLabel="%"
                    phases={phasesByMethod[bm.id] ?? []}
                    objectives={states.map((o) => ({ id: o.id, name: o.name, targetValue: o.targetValue, state: o.state, masteredAt: o.masteredAt }))}
                  />
                  <PhaseManager behaviorMethodId={bm.id} phases={phasesByMethod[bm.id] ?? []} />
                  <ObjectiveProgress
                    objectives={states.map((o) => ({ id: o.id, name: o.name, direction: o.direction, targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions, state: o.state, masteredAt: o.masteredAt }))}
                    points={pts.map((p) => ({ date: p.date, value: p.value }))}
                  />
                </>
              );
            })()}
          </CardContent>
```

- [ ] **Step 4: Verificar tipos, lint y tests**

Run: `npx tsc --noEmit && npx eslint "src/app/(app)/reports/page.tsx" "src/app/(app)/reports/_components/objective-progress.tsx" && npx vitest run tests/objectives.test.ts tests/objectives-actions.test.ts`
Expected: PASS (tipos OK, eslint OK, 15 tests de objetivos verdes).

- [ ] **Step 5: Commit**

```bash
git add src/app/\(app\)/reports/_components/objective-progress.tsx src/app/\(app\)/reports/page.tsx
git commit -m "$(printf 'feat(objectives): progreso + confirmar dominio + líneas en Por método\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

## Task 9: Verificación manual

**Files:** ninguno.

- [ ] **Step 1: Build + server local**

Run: `npm run build && (lsof -tiTCP:3100 -sTCP:LISTEN | xargs kill -9 2>/dev/null; nohup npx next start -p 3100 > /tmp/srv.log 2>&1 &) && sleep 8 && curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3100/login`
Expected: build OK, `200`.

- [ ] **Step 2: Manejar con Playwright (WebKit) y verificar**

Login `demo@databa.app` / `demo1234`. Flujo:
1. Ir al perfil de un estudiante → editar un método → **crear un objetivo** (ej. nombre "Meta", ≥, valor dentro del rango de datos del método, 3 sesiones). Verificar que aparece en la lista.
2. Ir a `/reports?tab=method` → en la card del método: ver la **línea horizontal de meta** y el **progreso** ("x/3 sesiones").
3. Si con los datos actuales el criterio se cumple → aparece **"Marcar dominado"** → clickear → aparece la **marca vertical** de dominio y el objetivo pasa a "✓ dominado". (Si no se cumple con datos reales, crear un objetivo con un umbral fácil de cumplir para probar el flujo.)
4. Cambiar el método a **Secuencial** con 2 objetivos: solo el primero activo; al dominarlo, se activa el segundo.
5. Screenshot a `/tmp/objectives.png`.

Expected: línea de meta + progreso visibles; confirmar dominio dibuja la marca; secuencial activa el siguiente. Sin errores de consola.

- [ ] **Step 3: Verdict** — si todo pasó, listo para merge. No commitear en este task.

---

## Notas de alcance

**Fuera de v1 (no implementar):** el `Goal`/LTG de B (el `goalId` queda nullable listo); condiciones de "N instructores/contextos"; objetivos en General/Por estudiante; alertas/notificaciones.
