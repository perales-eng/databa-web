# Objetivo a largo plazo (unificación Programa + LTG) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Unificar "Programa" (BehaviorMethod) y "Objetivo a largo plazo" en un solo concepto, con creación que incluye Procedimiento, objetivos de corto plazo (con descripción, criterio adaptado al método, fechas = fases, estado) y un Objetivo a largo plazo destacado; quitar de la UI la feature de agrupación LTG (Goal); y renombrar "Programa" → "Objetivo a largo plazo" en toda la app (y "Nombre de la conducta" → "Programa").

**Architecture:** Reusa el modelo existente (BehaviorMethod + Objective + Phase + gráfico). Se agregan campos a BehaviorMethod (`procedure`, `isReduction`) y a Objective (`description`, `startDate`, `endDate`, `isLongTerm`). La lógica de estado de objetivos gana un estado "en progreso". El `Goal` (LTG) y su UI se desenganchan del perfil (modelo se conserva). Rename de terminología app-wide.

**Tech Stack:** Next.js (ver node_modules/next/dist/docs), Prisma + Postgres (Neon), Zod, React client components, Recharts, Vitest.

**Decisiones cerradas:** rename en TODA la app · LTG se quita solo de la UI (datos se conservan).

---

## File structure (qué toca cada fase)

- `prisma/schema.prisma` — campos nuevos (Fase 1)
- `src/lib/reports/objectives.ts` — derivación de estado con "en progreso" + OLP (Fase 2)
- `src/server/behaviors.ts` — persistir `procedure`, `isReduction`, functionTypes condicional (Fase 3)
- `src/server/objectives.ts` — persistir `description`, `startDate`, `endDate`, `isLongTerm` (Fase 3)
- `src/components/behaviors/behavior-method-form.tsx` — formulario unificado (Fase 4)
- `src/app/(app)/students/[id]/page.tsx` — sección renombrada + quitar GoalManager (Fase 5)
- `src/app/(app)/reports/_components/trend-chart.tsx` + `reports/page.tsx` — fechas de objetivo como fases (Fase 6)
- Rename app-wide (Fase 7) — lista de archivos abajo
- `tests/*` — unidad por fase

---

## Task 1: Schema — campos nuevos + migración

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Agregar campos a `BehaviorMethod`** (después de `description`)

```prisma
  procedure      String?               // pasos de enseñanza (texto libre)
  isReduction    Boolean  @default(false) // conducta a disminuir → habilita Función(es) y criterio ≤
```

- [ ] **Step 2: Agregar campos a `Objective`** (después de `description`)

```prisma
  // description ya puede no existir — si falta, agregarlo:
  description         String?
  startDate           DateTime?         // = línea de fase en el gráfico
  endDate             DateTime?
  isLongTerm          Boolean  @default(false) // el OLP destacado (máx 1 por método)
```

(Nota: `Objective` ya tiene `name, direction, targetValue, consecutiveSessions, order, goalId, masteredAt`. `description` NO existe aún — agregarlo.)

- [ ] **Step 3: Crear y aplicar migración (DEV)**

Run: `npx prisma migrate dev --name add_olp_fields --skip-generate && npx prisma generate`
Expected: "Your database is now in sync" + client regenerado.

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(schema): campos para Objetivo a largo plazo (procedure, isReduction, objective dates/description/isLongTerm)"
```

---

## Task 2: Lógica de estado de objetivos ("en progreso" + OLP)

El estado hoy es `pending | active | mastered` (derivado en `src/lib/reports/objectives.ts`). Se agrega semántica de **progreso visible**: un objetivo (incluido el OLP) está "en progreso" cuando el método ya tiene al menos una medición y no está dominado.

**Files:**
- Modify: `src/lib/reports/objectives.ts`
- Test: `tests/objectives-progress.test.ts`

- [ ] **Step 1: Test que falla**

```typescript
import { describe, it, expect } from "vitest";
import { displayStatus } from "@/lib/reports/objectives";

describe("displayStatus", () => {
  it("no iniciado si el método no tiene mediciones", () => {
    expect(displayStatus({ masteredAt: null }, { hasData: false })).toBe("no_iniciado");
  });
  it("en progreso si hay datos y no está dominado", () => {
    expect(displayStatus({ masteredAt: null }, { hasData: true })).toBe("en_progreso");
  });
  it("logrado si masteredAt está seteado", () => {
    expect(displayStatus({ masteredAt: "2026-05-01" }, { hasData: true })).toBe("logrado");
  });
});
```

- [ ] **Step 2: Correr y ver fallar**

Run: `npx vitest run tests/objectives-progress.test.ts`
Expected: FAIL (`displayStatus` no existe).

- [ ] **Step 3: Implementar**

```typescript
export type DisplayStatus = "no_iniciado" | "en_progreso" | "logrado";

/** Estado para mostrar al usuario (incluye el OLP). "en progreso" apenas el
 *  programa arrancó (hay ≥1 medición) y aún no se cumplió el criterio. */
export function displayStatus(
  obj: { masteredAt: string | null },
  method: { hasData: boolean },
): DisplayStatus {
  if (obj.masteredAt) return "logrado";
  return method.hasData ? "en_progreso" : "no_iniciado";
}
```

- [ ] **Step 4: Correr y ver pasar**

Run: `npx vitest run tests/objectives-progress.test.ts` → PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/reports/objectives.ts tests/objectives-progress.test.ts
git commit -m "feat(objectives): displayStatus con 'en progreso' para OCP/OLP"
```

---

## Task 3: Server actions — persistir campos nuevos

### 3a. `behaviors.ts` (BehaviorMethod)

**Files:**
- Modify: `src/server/behaviors.ts`
- Test: `tests/behaviors-update.test.ts` (ampliar)

- [ ] **Step 1: Test que falla** — agregar al describe de `updateBehaviorMethod`:

```typescript
it("persiste procedure e isReduction", async () => {
  mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({ id: "bm-1", organizationId: "org-1", methodType: "FREQUENCY", deletedAt: null });
  mockDb.behaviorMethod.update.mockResolvedValueOnce({ id: "bm-1" });
  const fd = new FormData();
  fd.set("behaviorName", "Reducir mouthing");
  fd.set("saveFrequency", "true"); fd.set("saveTotalOccurrences", "true"); fd.set("saveIRT", "false");
  fd.set("procedure", "1. Mordedor disponible. 2. Reforzar.");
  fd.set("isReduction", "true");
  fd.set("functionTypes", "Sensorial, Automático");
  await updateBehaviorMethod("bm-1", "student-1", fd);
  expect(mockDb.behaviorMethod.update).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ procedure: "1. Mordedor disponible. 2. Reforzar.", isReduction: true }),
  }));
});
it("ignora functionTypes si NO es conducta a disminuir", async () => {
  mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({ id: "bm-1", organizationId: "org-1", methodType: "FREQUENCY", deletedAt: null });
  mockDb.behaviorMethod.update.mockResolvedValueOnce({ id: "bm-1" });
  const fd = new FormData();
  fd.set("behaviorName", "Pedir ayuda"); fd.set("saveFrequency","true"); fd.set("saveTotalOccurrences","true"); fd.set("saveIRT","false");
  fd.set("isReduction", "false"); fd.set("functionTypes", "Escape");
  await updateBehaviorMethod("bm-1", "student-1", fd);
  expect(mockDb.behaviorMethod.update).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ isReduction: false, functionTypes: [] }),
  }));
});
```

- [ ] **Step 2: Correr y ver fallar** — `npx vitest run tests/behaviors-update.test.ts` → FAIL

- [ ] **Step 3: Implementar en `baseSchema` y en create/update de `behaviors.ts`:**
  - Agregar al schema: `procedure: z.string().max(2000).optional().or(z.literal(""))`, `isReduction: z.string().optional()` (checkbox → "true"/"false"/ausente).
  - Parsear: `procedure: formData.get("procedure") ?? undefined`, `isReduction: formData.get("isReduction") ?? undefined`.
  - En `data`: `procedure: base.data.procedure?.trim() || null`, `isReduction: base.data.isReduction === "true"`.
  - `functionTypes`: solo si `isReduction === "true"`; si no, `[]`.

```typescript
const isReduction = base.data.isReduction === "true";
const functionTypes = isReduction && base.data.functionTypes
  ? base.data.functionTypes.split(",").map((s) => s.trim()).filter(Boolean)
  : [];
// ...data: { ..., procedure: base.data.procedure?.trim() || null, isReduction, functionTypes }
```

- [ ] **Step 4: Correr y ver pasar** → PASS (y el resto del archivo verde)

- [ ] **Step 5: Commit** — `git commit -m "feat(behaviors): persistir procedure/isReduction; functionTypes condicional"`

### 3b. `objectives.ts` (Objective)

**Files:**
- Modify: `src/server/objectives.ts`
- Test: `tests/objectives-actions.test.ts` (ampliar)

- [ ] **Step 1: Test que falla** — crear/actualizar objetivo persiste `description`, `startDate`, `endDate`, `isLongTerm`. (Seguir el patrón de mock existente en el archivo; assert `expect.objectContaining({ description, startDate, endDate, isLongTerm })`.)

- [ ] **Step 2: Ver fallar.**

- [ ] **Step 3: Implementar** — extender el schema Zod y el `data` de create/update de objetivos con los 4 campos (fechas: `z.coerce.date().optional()`; isLongTerm: boolean desde "true").

- [ ] **Step 4: Ver pasar.**

- [ ] **Step 5: Commit** — `git commit -m "feat(objectives): description, fechas inicio/fin, isLongTerm"`

---

## Task 4: Formulario unificado (behavior-method-form.tsx)

Referencia visual aprobada: `~/Downloads/databa-propuestas/1c-rediseno-objetivo-largo-plazo.html` (v2).

**Files:**
- Modify: `src/components/behaviors/behavior-method-form.tsx`

- [ ] **Step 1:** Renombrar label del campo `behaviorName`: "Nombre de la conducta *" → **"Programa *"**.
- [ ] **Step 2:** Agregar checkbox `isReduction` (name="isReduction", value "true"/"false" vía input hidden o checkbox controlado) con label "¿Es una conducta a disminuir (reducir)?".
- [ ] **Step 3:** Mostrar el bloque **Función(es) operante** SOLO si `isReduction` está marcado (estado React). Mantener name="functionTypes".
- [ ] **Step 4:** Agregar textarea **Procedimiento** (name="procedure").
- [ ] **Step 5:** En la sección de objetivos (que hoy vive en ObjectiveManager, página de edición): agregar por objetivo los campos **Descripción** (name), **Inicio/Fin** (date), y mostrar **Estado** (displayStatus). El selector de dirección (≥/≤) se precarga según `isReduction`. La unidad al lado del valor se deriva del `methodType` (mapa: FREQUENCY→"ocurrencias/sesión", DURATION→"s", LATENCY→"s", INTENSITY→"(1-5)", PERCENTAGE_OPPORTUNITY/TEMPORAL_SAMPLING→"%", INTENSITY escala). 
- [ ] **Step 6:** Marcar un objetivo como **OLP destacado** (`isLongTerm`): UI con un bloque resaltado; el OLP muestra estado "en progreso" vía displayStatus.
- [ ] **Step 7:** Verificar que el test de contrato `tests/form-action-contract.test.tsx` siga pasando (agregar `procedure`, `isReduction` al fixture `initial` y al chequeo de keys).
- [ ] **Step 8:** Typecheck + commit.

Run: `npx tsc --noEmit`

```bash
git commit -m "feat(form): formulario unificado Objetivo a largo plazo (procedure, isReduction, OCP con descripción/fechas/estado, OLP destacado)"
```

---

## Task 5: Perfil del estudiante — una sola sección

**Files:**
- Modify: `src/app/(app)/students/[id]/page.tsx`

- [ ] **Step 1:** StatCard (línea ~91): "Programas" → **"Objetivos a largo plazo"**.
- [ ] **Step 2:** CardTitle (línea ~150): "Programas" → **"Objetivos a largo plazo"**; subtítulo acorde. Botón "+ Nuevo" se mantiene.
- [ ] **Step 3:** Eliminar la sección GoalManager (líneas ~188-192) y su import (línea 9). (El componente `goal-manager.tsx` y el modelo Goal se conservan; solo se desengancha del perfil.)
- [ ] **Step 4:** Mostrar en cada item el estado (displayStatus) si aplica.
- [ ] **Step 5:** Typecheck + commit — `git commit -m "feat(profile): una sola sección 'Objetivos a largo plazo'; quitar sección LTG de la UI"`

---

## Task 6: Gráfico — fechas de objetivo como líneas de fase

**Files:**
- Modify: `src/app/(app)/reports/_components/trend-chart.tsx`, `src/app/(app)/reports/page.tsx`
- Test: `tests/aim-line.test.ts` (ya existe; no romper)

- [ ] **Step 1:** `page.tsx`: construir líneas de fase también desde `objective.startDate` (además de las `Phase` existentes). Pasar al chart como parte de `phases` (o un nuevo prop `objectivePhases`).
- [ ] **Step 2:** `trend-chart.tsx`: dibujar esas líneas con el label del objetivo (ej. "OCP1 ≤8"). Reusa `ReferenceLine` existente.
- [ ] **Step 3:** Typecheck + correr `npx vitest run` (todo verde) + commit.

---

## Task 7: Rename de terminología app-wide

Mapa de reemplazo (user-facing):
- **"Programa" / "Programas"** (refiriéndose al BehaviorMethod) → **"Objetivo a largo plazo" / "Objetivos a largo plazo"**
- **"Nombre de la conducta"** → **"Programa"** (ya hecho en Task 4)
- Botones: "Crear programa"→"Crear objetivo a largo plazo"; "Nuevo programa"→"Nuevo objetivo a largo plazo"; "Editar programa"→"Editar objetivo a largo plazo".
- Reportes: tab "Por programa"→"Por objetivo"; KPI "Programas activos"→"Objetivos a largo plazo activos"; filtro "Programa / conducta"→"Objetivo / conducta".
- PDF (`pdf-template.tsx`): columnas/labels equivalentes.

**Files (revisar cada uno):**
`src/app/(app)/students/[id]/behaviors/new/page.tsx`, `.../[bmId]/edit/page.tsx`, `.../behaviors/delete-button.tsx`, `src/app/(app)/reports/page.tsx`, `reports/_components/tabs.tsx`, `reports/_components/report-filters.tsx`, `src/app/(app)/settings/page.tsx`, `settings/behaviors/page.tsx`, `settings/behaviors/_components/behavior-form.tsx`, `src/app/(app)/dashboard/page.tsx`, `src/app/(app)/sessions/[id]/page.tsx`, `sessions/[id]/measure/measure-shell.tsx`, `src/lib/reports/pdf-template.tsx`.

- [ ] **Step 1:** Editar cada archivo reemplazando SOLO strings user-facing (no identificadores/variables/rutas). Server-side: revisar mensajes de error en `server/behaviors.ts`, `objectives.ts`, `phases.ts`, `measurements.ts`, `progress.ts` ("programa no encontrado" → "objetivo a largo plazo no encontrado") y ajustar los tests que afirman esos strings.
- [ ] **Step 2:** `grep -rniE "\\bprograma" src --include="*.tsx" --include="*.ts" | grep -v node_modules` y revisar que lo que quede sea intencional (el campo "Programa").
- [ ] **Step 3:** Typecheck + `npx vitest run` + commit — `git commit -m "feat(i18n): renombrar 'Programa' → 'Objetivo a largo plazo' en toda la app"`

---

## Task 8: Verificación integral + deploy

- [ ] **Step 1:** `npx tsc --noEmit` limpio.
- [ ] **Step 2:** `npx vitest run` — todo verde.
- [ ] **Step 3:** `npm run build` — OK.
- [ ] **Step 4:** Verificación en vivo (local, skill `verify`): crear un Objetivo a largo plazo con OCP + OLP, marcar conducta a disminuir, ver gráfico con fases por objetivo.
- [ ] **Step 5:** PR → merge a main → Vercel aplica la migración en prod (`prisma migrate deploy`). Confirmar deploy `Production/success`.

---

## Self-review (cobertura del spec)
- Renombrar sección + quitar LTG → Task 5. ✅
- Campo "Programa", método, Procedimiento, OCP (descripción, criterio adaptado, nº sesiones, fechas, estado), OLP destacado → Tasks 3,4. ✅
- OLP "en progreso" al arrancar → Task 2. ✅
- Función(es) condicional a "conducta a disminuir" → Task 3a, 4. ✅
- Fechas = líneas de fase → Task 6. ✅
- Rename app-wide → Task 7. ✅
- Criterio adaptado al método → Task 4 Step 5 (mapa de unidades). ✅
