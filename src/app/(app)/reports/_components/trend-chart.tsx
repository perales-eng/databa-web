"use client";

import * as React from "react";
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
import { computeAimLine } from "@/lib/reports/aim-line";
import { segmentSeries } from "@/lib/reports/segments";

export type TrendChartProps = {
  data: { date: string; value: number; count: number }[];
  variant?: "line" | "bar";
  height?: number;
  yLabel?: string;
  phases?: { id: string; name: string; date: string }[];
  objectives?: {
    id: string; name: string; targetValue: number;
    state: "pending" | "active" | "mastered"; masteredAt: string | null;
  }[];
};

// Tooltip propio: con la línea partida en segmentos cada punto expone su valor en
// una sola clave `seg{k}`; mostramos el valor real una vez (y evitamos el ruido de
// las series en null).
function TrendTooltip(props: {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ payload?: { date?: string; value?: number } }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const row = props.payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-md border bg-background px-2 py-1 text-xs shadow-sm">
      <div className="font-semibold">{row.date ?? props.label}</div>
      <div>{typeof row.value === "number" ? row.value.toFixed(2) : String(row.value ?? "")}</div>
    </div>
  );
}

export function TrendChart({ data, variant = "line", height = 220, yLabel, phases, objectives }: TrendChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex h-[180px] items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground">
        Sin datos en el rango seleccionado
      </div>
    );
  }

  const dates = data.map((d) => d.date); // ya vienen ordenadas asc desde las aggregations
  const phaseLines = (phases ?? [])
    .map((p) => ({ ...p, anchor: phaseAnchorDate(dates, p.date) }))
    .filter((p): p is typeof p & { anchor: string } => p.anchor !== null);

  const objList = objectives ?? [];
  const targetLines = objList.filter((o) => o.state === "active");
  const phaseAnchors = phaseLines.map((p) => p.anchor);
  const aimLines = targetLines
    .map((o) => ({ o, aim: computeAimLine(dates, data, phaseAnchors, o.targetValue) }))
    .filter((x): x is { o: typeof x.o; aim: NonNullable<typeof x.aim> } => x.aim !== null);
  // Cada objetivo cumplido (masteredAt) marca la transición a la fase siguiente.
  const masteredLines = objList
    .filter((o) => o.state === "mastered" && o.masteredAt)
    .map((o) => ({ ...o, anchor: phaseAnchorDate(dates, o.masteredAt as string) }))
    .filter((o): o is typeof o & { anchor: string } => o.anchor !== null);

  // Límites de fase (manuales + transiciones de objetivos) donde la línea NO se une.
  const boundaries = Array.from(new Set([...phaseAnchors, ...masteredLines.map((m) => m.anchor)]));
  const seg = segmentSeries(data.map((d) => ({ date: d.date, value: d.value })), boundaries);
  // seg.data incluye `value` (usado por el Bar y el tooltip) además de las claves seg{k}.
  const chartData = seg.data;

  const Chart = variant === "bar" ? BarChart : LineChart;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <Chart data={chartData} margin={{ top: 8, right: 12, left: -8, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
        <YAxis
          tick={{ fontSize: 11 }}
          label={
            yLabel
              ? { value: yLabel, angle: -90, position: "insideLeft", style: { fontSize: 11 } }
              : undefined
          }
        />
        <Tooltip content={<TrendTooltip />} />
        {phaseLines.map((p) => (
          <ReferenceLine
            key={p.id}
            x={p.anchor}
            stroke="hsl(var(--muted-foreground))"
            strokeDasharray="4 4"
            label={{ value: p.name, position: "top", fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
          />
        ))}
        {targetLines.map((o) => (
          <ReferenceLine
            key={`t-${o.id}`}
            y={o.targetValue}
            stroke="hsl(var(--primary))"
            strokeDasharray="2 4"
            label={{ value: `meta: ${o.targetValue}`, position: "right", fontSize: 9, fill: "hsl(var(--primary))" }}
          />
        ))}
        {aimLines.map(({ o, aim }) => (
          <ReferenceLine
            key={`aim-${o.id}`}
            segment={[
              { x: aim.fromDate, y: aim.fromValue },
              { x: aim.toDate, y: aim.toValue },
            ]}
            stroke="#ea580c"
            strokeDasharray="6 4"
            strokeWidth={2}
            ifOverflow="extendDomain"
            label={{ value: "esperado", position: "insideBottomLeft", fontSize: 9, fill: "#ea580c" }}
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
        {variant === "bar" ? (
          <Bar dataKey="value" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
        ) : (
          seg.keys.map((k) => (
            <Line
              key={k}
              type="linear"
              dataKey={k}
              stroke="hsl(var(--primary))"
              strokeWidth={2}
              dot={{ r: 3 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          ))
        )}
      </Chart>
    </ResponsiveContainer>
  );
}
