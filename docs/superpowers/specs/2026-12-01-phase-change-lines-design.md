# Líneas de cambio de fase (phase change lines) — Diseño

Fecha: 2026-12-01

## Objetivo

Permitir marcar **cambios de fase/condición** (ej. "Línea base" → "Intervención")
en los gráficos de reportes y renderizarlos como **líneas verticales punteadas con
etiqueta**, siguiendo la convención ABA de diseño de sujeto único.

## Decisiones (del brainstorming)

- **Granularidad:** por **conducta/método** (`behaviorMethod`). Cada gráfico (una
  conducta) tiene su propia secuencia de fases.
- **Anclaje temporal:** por **fecha** (consistente con la agregación por día).
- **UI de carga:** **desde la gráfica**, en la pestaña **Por método** de Reportes.

## 1. Modelo de datos

Tabla nueva `Phase`:

```prisma
model Phase {
  id               String         @id @default(cuid())
  behaviorMethodId String
  behaviorMethod   BehaviorMethod @relation(fields: [behaviorMethodId], references: [id], onDelete: Cascade)
  name             String         // "Línea base", "Intervención", "Reversión", etc.
  startDate        DateTime       // fecha de inicio de la fase (se usa solo la parte de fecha)
  createdAt        DateTime       @default(now())
  updatedAt        DateTime       @updatedAt

  @@index([behaviorMethodId])
}
```

- En `BehaviorMethod` agregar la relación inversa: `phases Phase[]`.
- `onDelete: Cascade`: si se borra el método, se borran sus fases.
- Migración con `prisma migrate dev` (local) → se aplica en prod con el
  `prisma migrate deploy` del build. **La DB nueva está en São Paulo (sa-east-1).**

## 2. Server actions + carga

Archivo nuevo `src/server/phases.ts`. Todas verifican ownership por organización
vía `behaviorMethod → student → organizationId` (patrón existente con
`requireOrganization`):

- `createPhase(behaviorMethodId, { name, startDate })` → `{ ok, id } | { ok:false, error }`.
- `updatePhase(id, { name, startDate })`.
- `deletePhase(id)`.

Validación: `name` requerido (1–40 chars), `startDate` fecha válida. Normalizar
`startDate` a `YYYY-MM-DD` (se compara como string con las fechas agregadas, que
ya vienen en ese formato de `src/lib/reports/aggregations.ts`).

Carga: una query dedicada `listPhasesForMethods(organizationId, methodIds[])`
(no se mezcla con `loadReportData`). La reports page la ejecuta junto al resto de
la data y pasa a `MethodTab` un `Map<behaviorMethodId, Phase[]>`.

## 3. UI / flujo

En `MethodTab` (pestaña "Por método"), cada card de método (una conducta) suma un
**gestor de fases** (componente cliente `PhaseManager`):

- Lista las fases existentes (nombre + fecha) con editar / borrar.
- Botón **"Agregar línea de fase"** → form inline: input `date` + input de texto
  para el nombre, con `<datalist>` de sugerencias ("Línea base", "Intervención",
  "Reversión", "Seguimiento").
- Al guardar: llama al server action → `router.refresh()` (y el mecanismo
  existente `mutate()`/`QUEUE_SYNCED_EVENT` para refrescar). Se ve la línea al
  instante.

`PhaseManager` recibe `behaviorMethodId` y `phases` y es "use client".

## 4. Render en la gráfica

`TrendChart` suma un prop opcional `phases?: { date: string; name: string }[]`.
Por cada fase:

- Calcular la **fecha de anclaje** = la primera fecha del dataset `>= startDate`
  (= primera sesión de la nueva fase). Si no hay ninguna `>=` (fase posterior a
  todos los datos) → se omite esa línea. Si `startDate` es anterior a todo el
  dataset → se ancla a la primera fecha.
- Renderizar `<ReferenceLine x={fechaAnclaje} stroke strokeDasharray="4 4"
  label={{ value: name, position: "top", fontSize: 10 }} />`.
- Razón del anclaje: el eje X es **categórico por fecha**; `ReferenceLine` sobre
  un eje categórico solo cae en categorías existentes. Anclar a la primera sesión
  de la fase es la aproximación estándar y legible.

Se usa en los charts de la pestaña **Por método** (cada uno es un `behaviorMethod`
→ se le pasan sus fases). Las mediciones cuantitativas (`trendMeasurement`),
oportunidades (`trendOpportunity`) y temporal (`trendTemporal`) comparten el mismo
`TrendChart`, así que todas soportan fases.

## 5. Alcance

**En v1:**
- Modelo `Phase` + migración.
- Server actions CRUD con scoping por organización.
- Gestor de fases (agregar/editar/borrar) en la pestaña **Por método**.
- Líneas verticales punteadas + etiqueta en los charts de esa pestaña.

**Fuera de v1 (posibles follow-ups):**
- **v1.1 — cortar la línea de datos entre fases** (no conectar puntos a través de
  un cambio de fase; cada fase es un segmento separado). Es el estándar ABA
  "puro"; se difiere por complejidad (segmentar la serie con nulls o múltiples
  `<Line>`).
- Fases en las pestañas **General** y **Por estudiante** (ambiguas: agregados /
  overlay multi-método).
- Fases en el **export PDF**.

## 6. Edge cases

- Fase con `startDate` fuera del rango de datos filtrado → se omite la línea (o se
  ancla a la primera fecha si es anterior a todo).
- Varias fases el mismo día → se dibujan en la misma categoría (se solapan las
  etiquetas; aceptable en v1, raro en la práctica).
- Borrar una fase → desaparece la línea tras refresh.
- Zona horaria: se guarda y compara solo la parte `YYYY-MM-DD` para evitar
  corrimientos por TZ.

## 7. Testing

- **Unit** (`src/lib/reports/` o junto a `TrendChart`): la función de cálculo de
  fecha de anclaje (varios casos: startDate antes/dentro/después del dataset,
  dataset vacío).
- **Unit/server**: el check de ownership por organización en los server actions.
- **Manual/Playwright**: agregar una fase desde la pestaña Por método, ver la
  línea punteada con etiqueta; editar; borrar; screenshot de verificación.
