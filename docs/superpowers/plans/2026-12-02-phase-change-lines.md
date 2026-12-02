# Líneas de cambio de fase — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Marcar cambios de fase/condición ABA (ej. "Línea base" → "Intervención") por conducta y renderizarlos como líneas verticales punteadas con etiqueta en los gráficos de la pestaña "Por método" de Reportes.

**Architecture:** Tabla `Phase` ligada a `BehaviorMethod`. Server actions CRUD con scoping por organización. La reports page carga las fases y las pasa a `MethodTab`. Un componente cliente `PhaseManager` administra las fases por gráfico; `TrendChart` dibuja un `ReferenceLine` por fase, anclado a la primera fecha de datos ≥ `startDate`.

**Tech Stack:** Next.js 16 (App Router, RSC, server actions), Prisma + Postgres (Neon sa-east-1), recharts, Zod, vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-phase-change-lines-design.md`

**Pre-requisito:** El Postgres local (Docker `databa-postgres`, puerto 5433, DB `databa_dev`) debe estar corriendo para las migraciones y el server local. Verificar con `docker ps | grep databa-postgres`; si no está, `docker start databa-postgres`.

---

## File Structure

- `prisma/schema.prisma` — modelo `Phase` + relación en `BehaviorMethod` (modify).
- `src/lib/reports/phases.ts` — helper puro `phaseAnchorDate` (create).
- `tests/phases.test.ts` — test del helper (create).
- `src/server/phases.ts` — server actions `createPhase`/`updatePhase`/`deletePhase` (create).
- `tests/phases-actions.test.ts` — tests de los server actions (create).
- `src/server/queries-reports.ts` — `listPhasesForMethods` (modify).
- `src/app/(app)/reports/_components/trend-chart.tsx` — prop `phases` + `ReferenceLine` (modify).
- `src/app/(app)/reports/_components/phase-manager.tsx` — UI cliente CRUD (create).
- `src/app/(app)/reports/page.tsx` — cargar fases y pasarlas a `MethodTab`; render de `PhaseManager` + `phases` en cada card de método (modify).

---

## Task 1: Modelo `Phase` + migración

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Agregar la relación inversa en `BehaviorMethod`**

En `model BehaviorMethod`, junto a las otras relaciones (después de `temporalSamplingResults ...`), agregar:

```prisma
  phases            Phase[]
```

- [ ] **Step 2: Agregar el modelo `Phase`** (al final del archivo, antes de cerrar / junto a los otros modelos)

```prisma
model Phase {
  id               String         @id @default(cuid())
  behaviorMethodId String
  name             String
  startDate        DateTime
  createdAt        DateTime       @default(now())
  updatedAt        DateTime       @updatedAt

  behaviorMethod BehaviorMethod @relation(fields: [behaviorMethodId], references: [id], onDelete: Cascade)

  @@index([behaviorMethodId])
}
```

- [ ] **Step 3: Crear y aplicar la migración (DB local)**

Run: `npx prisma migrate dev --name add_phase`
Expected: crea `prisma/migrations/<ts>_add_phase/migration.sql`, la aplica a `databa_dev`, y regenera el client. Sin errores.

- [ ] **Step 4: Verificar que el tipo `Phase` existe en el client**

Run: `npx tsc --noEmit`
Expected: PASS (sin errores nuevos).

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(phases): modelo Phase + migración"
```

---

## Task 2: Helper puro `phaseAnchorDate` (TDD)

Calcula a qué fecha del dataset se ancla la línea de una fase: la primera fecha `>= startDate`. Si no hay ninguna (fase posterior a todos los datos) → `null` (no se dibuja).

**Files:**
- Create: `src/lib/reports/phases.ts`
- Test: `tests/phases.test.ts`

- [ ] **Step 1: Escribir el test que falla**

```ts
// tests/phases.test.ts
import { describe, it, expect } from "vitest";
import { phaseAnchorDate } from "@/lib/reports/phases";

describe("phaseAnchorDate", () => {
  const dates = ["2026-05-01", "2026-05-03", "2026-05-05"];

  it("ancla a la primera fecha >= startDate (dentro del rango)", () => {
    expect(phaseAnchorDate(dates, "2026-05-02")).toBe("2026-05-03");
    expect(phaseAnchorDate(dates, "2026-05-03")).toBe("2026-05-03");
  });

  it("si startDate es anterior a todo, ancla a la primera fecha", () => {
    expect(phaseAnchorDate(dates, "2026-04-20")).toBe("2026-05-01");
  });

  it("si startDate es posterior a todo, devuelve null", () => {
    expect(phaseAnchorDate(dates, "2026-05-06")).toBeNull();
  });

  it("dataset vacío devuelve null", () => {
    expect(phaseAnchorDate([], "2026-05-02")).toBeNull();
  });
});
```

- [ ] **Step 2: Correr el test para ver que falla**

Run: `npx vitest run tests/phases.test.ts`
Expected: FAIL (`phaseAnchorDate` no existe / módulo no encontrado).

- [ ] **Step 3: Implementar el helper**

```ts
// src/lib/reports/phases.ts

/**
 * Fecha del dataset a la que se ancla la línea de una fase: la primera fecha
 * (ordenada asc, formato YYYY-MM-DD) que sea >= startDate. Si no hay ninguna
 * (la fase arranca después de todos los datos) devuelve null y no se dibuja.
 * Las comparaciones son de strings YYYY-MM-DD (orden lexicográfico = cronológico).
 */
export function phaseAnchorDate(
  sortedDates: string[],
  startDate: string,
): string | null {
  for (const d of sortedDates) {
    if (d >= startDate) return d;
  }
  return null;
}
```

- [ ] **Step 4: Correr el test para ver que pasa**

Run: `npx vitest run tests/phases.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/reports/phases.ts tests/phases.test.ts
git commit -m "feat(phases): helper phaseAnchorDate con tests"
```

---

## Task 3: Server actions CRUD (TDD)

**Files:**
- Create: `src/server/phases.ts`
- Test: `tests/phases-actions.test.ts`

- [ ] **Step 1: Escribir los tests que fallan**

```ts
// tests/phases-actions.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const m = {
    behaviorMethod: { findFirst: vi.fn() },
    phase: { create: vi.fn(), update: vi.fn(), findFirst: vi.fn(), delete: vi.fn() },
  };
  return { mockDb: m };
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth-helpers", () => ({
  requireOrganization: vi.fn(async () => ({
    user: { id: "user-1" },
    organization: { id: "org-1", name: "Org" },
    role: "OWNER",
  })),
}));

import { createPhase, deletePhase } from "@/server/phases";

beforeEach(() => vi.clearAllMocks());

describe("createPhase", () => {
  it("crea la fase si el método pertenece a la organización", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({ id: "bm-1" });
    mockDb.phase.create.mockResolvedValueOnce({ id: "ph-1" });

    const res = await createPhase({ behaviorMethodId: "bm-1", name: "Intervención", startDate: "2026-06-01" });

    expect(res).toEqual({ ok: true, id: "ph-1" });
    expect(mockDb.behaviorMethod.findFirst).toHaveBeenCalledWith({
      where: { id: "bm-1", organizationId: "org-1" },
    });
    expect(mockDb.phase.create).toHaveBeenCalledWith({
      data: { behaviorMethodId: "bm-1", name: "Intervención", startDate: new Date("2026-06-01T00:00:00.000Z") },
    });
  });

  it("rechaza si el método no pertenece a la organización", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce(null);
    const res = await createPhase({ behaviorMethodId: "bm-x", name: "Intervención", startDate: "2026-06-01" });
    expect(res).toEqual({ ok: false, error: "Método no encontrado" });
    expect(mockDb.phase.create).not.toHaveBeenCalled();
  });

  it("rechaza nombre vacío", async () => {
    const res = await createPhase({ behaviorMethodId: "bm-1", name: "  ", startDate: "2026-06-01" });
    expect(res.ok).toBe(false);
    expect(mockDb.phase.create).not.toHaveBeenCalled();
  });
});

describe("deletePhase", () => {
  it("borra si la fase pertenece a la organización", async () => {
    mockDb.phase.findFirst.mockResolvedValueOnce({ id: "ph-1" });
    mockDb.phase.delete.mockResolvedValueOnce({ id: "ph-1" });
    const res = await deletePhase("ph-1");
    expect(res).toEqual({ ok: true });
    expect(mockDb.phase.findFirst).toHaveBeenCalledWith({
      where: { id: "ph-1", behaviorMethod: { organizationId: "org-1" } },
    });
    expect(mockDb.phase.delete).toHaveBeenCalledWith({ where: { id: "ph-1" } });
  });

  it("rechaza si la fase no es de la organización", async () => {
    mockDb.phase.findFirst.mockResolvedValueOnce(null);
    const res = await deletePhase("ph-x");
    expect(res).toEqual({ ok: false, error: "Fase no encontrada" });
    expect(mockDb.phase.delete).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Correr los tests para ver que fallan**

Run: `npx vitest run tests/phases-actions.test.ts`
Expected: FAIL (módulo `@/server/phases` no existe).

- [ ] **Step 3: Implementar los server actions**

```ts
// src/server/phases.ts
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/auth-helpers";

export type PhaseResult = { ok: true; id: string } | { ok: false; error: string };
export type PhaseOkResult = { ok: true } | { ok: false; error: string };

const phaseSchema = z.object({
  behaviorMethodId: z.string().min(1),
  name: z.string().trim().min(1, "El nombre es requerido").max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
});

function toDate(d: string): Date {
  return new Date(`${d}T00:00:00.000Z`);
}

export async function createPhase(input: {
  behaviorMethodId: string;
  name: string;
  startDate: string;
}): Promise<PhaseResult> {
  const { organization } = await requireOrganization();
  const parsed = phaseSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const method = await db.behaviorMethod.findFirst({
    where: { id: parsed.data.behaviorMethodId, organizationId: organization.id },
  });
  if (!method) return { ok: false, error: "Método no encontrado" };

  const phase = await db.phase.create({
    data: {
      behaviorMethodId: parsed.data.behaviorMethodId,
      name: parsed.data.name,
      startDate: toDate(parsed.data.startDate),
    },
  });
  revalidatePath("/reports");
  return { ok: true, id: phase.id };
}

export async function updatePhase(
  id: string,
  input: { name: string; startDate: string },
): Promise<PhaseOkResult> {
  const { organization } = await requireOrganization();
  const parsed = phaseSchema
    .omit({ behaviorMethodId: true })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const existing = await db.phase.findFirst({
    where: { id, behaviorMethod: { organizationId: organization.id } },
  });
  if (!existing) return { ok: false, error: "Fase no encontrada" };

  await db.phase.update({
    where: { id },
    data: { name: parsed.data.name, startDate: toDate(parsed.data.startDate) },
  });
  revalidatePath("/reports");
  return { ok: true };
}

export async function deletePhase(id: string): Promise<PhaseOkResult> {
  const { organization } = await requireOrganization();
  const existing = await db.phase.findFirst({
    where: { id, behaviorMethod: { organizationId: organization.id } },
  });
  if (!existing) return { ok: false, error: "Fase no encontrada" };

  await db.phase.delete({ where: { id } });
  revalidatePath("/reports");
  return { ok: true };
}
```

- [ ] **Step 4: Correr los tests para ver que pasan**

Run: `npx vitest run tests/phases-actions.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/server/phases.ts tests/phases-actions.test.ts
git commit -m "feat(phases): server actions CRUD con scoping por organización"
```

---

## Task 4: Query `listPhasesForMethods` (self-contained)

**Files:**
- Modify: `src/server/queries-reports.ts`

- [ ] **Step 1: Agregar `listPhasesForMethods` al final de `queries-reports.ts`**

```ts
export type PhaseDTO = { id: string; name: string; date: string };

/**
 * Fases de los métodos dados, agrupadas por behaviorMethodId. `date` es
 * YYYY-MM-DD (UTC) para comparar con las fechas agregadas de los charts.
 */
export async function listPhasesForMethods(
  organizationId: string,
  methodIds: string[],
): Promise<Record<string, PhaseDTO[]>> {
  if (methodIds.length === 0) return {};
  const rows = await db.phase.findMany({
    where: { behaviorMethodId: { in: methodIds }, behaviorMethod: { organizationId } },
    orderBy: { startDate: "asc" },
    select: { id: true, name: true, startDate: true, behaviorMethodId: true },
  });
  const out: Record<string, PhaseDTO[]> = {};
  for (const r of rows) {
    const date = r.startDate.toISOString().slice(0, 10);
    (out[r.behaviorMethodId] ??= []).push({ id: r.id, name: r.name, date });
  }
  return out;
}
```

- [ ] **Step 2: Verificar tipos** (solo agrega un export; nada se rompe)

Run: `npx tsc --noEmit`
Expected: PASS.

> El wiring en `page.tsx` (cargar e inyectar las fases a `MethodTab`) se hace en Task 6, junto con la extensión del tipo de `MethodTab`, para que `tsc` nunca quede roto entre tareas.

- [ ] **Step 3: Commit**

```bash
git add src/server/queries-reports.ts
git commit -m "feat(phases): query listPhasesForMethods"
```

---

## Task 5: `TrendChart` dibuja las líneas de fase

**Files:**
- Modify: `src/app/(app)/reports/_components/trend-chart.tsx`

- [ ] **Step 1: Importar `ReferenceLine`, el helper, y sumar el prop `phases`**

Cambiar el import de recharts para incluir `ReferenceLine`:

```ts
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { phaseAnchorDate } from "@/lib/reports/phases";
```

Actualizar el tipo de props y la firma:

```ts
export type TrendChartProps = {
  data: { date: string; value: number; count: number }[];
  variant?: "line" | "bar";
  height?: number;
  yLabel?: string;
  phases?: { id: string; name: string; date: string }[];
};

export function TrendChart({ data, variant = "line", height = 220, yLabel, phases }: TrendChartProps) {
```

- [ ] **Step 2: Calcular anclajes y renderizar los `ReferenceLine`**

Dentro de la función, después del early-return por `data.length === 0` y antes del `return`, calcular:

```ts
  const dates = data.map((d) => d.date); // ya vienen ordenadas asc desde las aggregations
  const phaseLines = (phases ?? [])
    .map((p) => ({ ...p, anchor: phaseAnchorDate(dates, p.date) }))
    .filter((p): p is typeof p & { anchor: string } => p.anchor !== null);
```

Dentro del `<Chart>`, inmediatamente antes del bloque `{variant === "bar" ? (...) : (...)}`, agregar:

```tsx
        {phaseLines.map((p) => (
          <ReferenceLine
            key={p.id}
            x={p.anchor}
            stroke="hsl(var(--muted-foreground))"
            strokeDasharray="4 4"
            label={{ value: p.name, position: "top", fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
          />
        ))}
```

- [ ] **Step 3: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: PASS para este archivo (el error de `MethodTab` persiste hasta Task 6).

- [ ] **Step 4: Commit**

```bash
git add src/app/\(app\)/reports/_components/trend-chart.tsx
git commit -m "feat(phases): TrendChart renderiza líneas de fase (ReferenceLine)"
```

---

## Task 6: `PhaseManager` (UI) + wiring en `MethodTab`

**Files:**
- Create: `src/app/(app)/reports/_components/phase-manager.tsx`
- Modify: `src/app/(app)/reports/page.tsx` (tipo de `MethodTab` + render de `PhaseManager` y prop `phases` en cada card)

- [ ] **Step 1: Crear `PhaseManager`**

```tsx
// src/app/(app)/reports/_components/phase-manager.tsx
"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createPhase, deletePhase } from "@/server/phases";

type Phase = { id: string; name: string; date: string };

const SUGGESTIONS = ["Línea base", "Intervención", "Reversión", "Seguimiento"];

export function PhaseManager({
  behaviorMethodId,
  phases,
}: {
  behaviorMethodId: string;
  phases: Phase[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [date, setDate] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function add() {
    setPending(true);
    setError(null);
    const res = await createPhase({ behaviorMethodId, name, startDate: date });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setName("");
    setDate("");
    setOpen(false);
    router.refresh();
  }

  async function remove(id: string) {
    await deletePhase(id);
    router.refresh();
  }

  return (
    <div className="mt-2 border-t pt-2">
      <div className="flex flex-wrap items-center gap-2">
        {phases.map((p) => (
          <span
            key={p.id}
            className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground"
          >
            {p.name} · {p.date}
            <button
              type="button"
              onClick={() => remove(p.id)}
              className="text-muted-foreground hover:text-destructive"
              aria-label={`Borrar fase ${p.name}`}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </span>
        ))}
        {!open && (
          <Button variant="outline" size="sm" className="h-7" onClick={() => setOpen(true)}>
            <Plus className="h-3 w-3" /> Línea de fase
          </Button>
        )}
      </div>

      {open && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <Input
            list="phase-suggestions"
            placeholder="Fase (ej. Intervención)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-8 w-48"
          />
          <datalist id="phase-suggestions">
            {SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-8 w-40"
          />
          <Button size="sm" className="h-8" onClick={add} disabled={pending || !name || !date}>
            {pending ? "Guardando…" : "Agregar"}
          </Button>
          <Button variant="ghost" size="sm" className="h-8" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          {error && <p className="w-full text-xs text-destructive">{error}</p>}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: En `page.tsx`: imports, carga de fases, prop a `MethodTab`, y tipo de `MethodTab`**

Cambiar el import de `queries-reports` (línea 5) para incluir la query:

```ts
import { loadReportData, listPhasesForMethods, type ReportFilters } from "@/server/queries-reports";
```

Agregar el import de `PhaseManager` (junto a los otros de `./_components/...`):

```ts
import { PhaseManager } from "./_components/phase-manager";
```

En `ReportsPage`, después de `const data = await loadReportData(organization.id, filters);`, agregar:

```ts
  const phasesByMethod = await listPhasesForMethods(
    organization.id,
    data.behaviorMethods.map((b) => b.id),
  );
```

En el render del tab de método (el bloque `else`, `<MethodTab .../>`), agregar la prop:

```tsx
        <MethodTab
          measurements={measurements}
          opportunities={opportunities}
          temporal={temporal}
          behaviorMethods={data.behaviorMethods}
          phasesByMethod={phasesByMethod}
        />
```

En la firma de `MethodTab`, agregar la prop `phasesByMethod`:

```ts
function MethodTab({
  measurements,
  opportunities,
  temporal,
  behaviorMethods,
  phasesByMethod,
}: {
  measurements: Parameters<typeof orgKpis>[0];
  opportunities: Parameters<typeof orgKpis>[1];
  temporal: Parameters<typeof orgKpis>[2];
  behaviorMethods: { id: string; behaviorName: string; methodType: string }[];
  phasesByMethod: Record<string, { id: string; name: string; date: string }[]>;
}) {
```

- [ ] **Step 3: Pasar `phases` al `TrendChart` y renderizar `PhaseManager` en los tres tipos de card**

En la card de `summary.map` (mediciones), reemplazar el `<CardContent>`:

```tsx
          <CardContent>
            <TrendChart
              data={trendMeasurement(byMethod.get(s.behaviorMethodId) ?? [])}
              variant="line"
              height={180}
              phases={phasesByMethod[s.behaviorMethodId] ?? []}
            />
            <PhaseManager
              behaviorMethodId={s.behaviorMethodId}
              phases={phasesByMethod[s.behaviorMethodId] ?? []}
            />
          </CardContent>
```

En la card de `oppMethods.map`, reemplazar el `<CardContent>`:

```tsx
          <CardContent>
            <TrendChart
              data={trendOpportunity(byOppMethod.get(bm.id) ?? [])}
              variant="line"
              height={180}
              yLabel="%"
              phases={phasesByMethod[bm.id] ?? []}
            />
            <PhaseManager behaviorMethodId={bm.id} phases={phasesByMethod[bm.id] ?? []} />
          </CardContent>
```

En la card de `tempMethods.map`, reemplazar el `<CardContent>`:

```tsx
          <CardContent>
            <TrendChart
              data={trendTemporal(byTempMethod.get(bm.id) ?? [])}
              variant="line"
              height={180}
              yLabel="%"
              phases={phasesByMethod[bm.id] ?? []}
            />
            <PhaseManager behaviorMethodId={bm.id} phases={phasesByMethod[bm.id] ?? []} />
          </CardContent>
```

- [ ] **Step 4: Verificar tipos, lint y tests**

Run: `npx tsc --noEmit && npx vitest run tests/phases.test.ts tests/phases-actions.test.ts`
Expected: PASS (tipos OK, 9 tests verdes).

- [ ] **Step 5: Commit**

```bash
git add src/app/\(app\)/reports/_components/phase-manager.tsx src/app/\(app\)/reports/page.tsx
git commit -m "feat(phases): PhaseManager (CRUD) + render de líneas en Por método"
```

---

## Task 7: Verificación manual en la app

**Files:** ninguno (verificación).

- [ ] **Step 1: Build + server local**

Run: `npm run build && (lsof -tiTCP:3100 -sTCP:LISTEN | xargs kill -9 2>/dev/null; nohup npx next start -p 3100 > /tmp/srv.log 2>&1 &) && sleep 8 && curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3100/login`
Expected: build OK, `200`.

- [ ] **Step 2: Manejar la app con Playwright (WebKit) y verificar**

Login con `demo@databa.app` / `demo1234` → ir a `/reports?tab=method` → en una card de método, abrir "Línea de fase", cargar nombre "Intervención" + una fecha dentro del rango de datos → Agregar. Verificar:
- Aparece el chip de la fase.
- En el gráfico aparece una línea vertical punteada con la etiqueta "Intervención".
- Borrar la fase (ícono tacho) → desaparece la línea.
- Screenshot a `/tmp/phases.png`.

Expected: línea punteada visible con etiqueta; se agrega y se borra sin errores de consola.

- [ ] **Step 3: Verdict**

Si todo pasó, la feature está lista para deploy. No commitear nada en este task (es verificación).

---

## Notas de alcance (del spec)

**Fuera de v1 (no implementar acá):** cortar la línea de datos entre fases (v1.1), fases en las pestañas General / Por estudiante, y fases en el export PDF.
