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

export type TrendChartProps = {
  data: { date: string; value: number; count: number }[];
  variant?: "line" | "bar";
  height?: number;
  yLabel?: string;
  phases?: { id: string; name: string; date: string }[];
  objectives?: {
    id: string; name: string; targetValue: number;
    state: "pending" | "active" | "mastered"; masteredAt: string | null;
    startDate?: string | null;
  }[];
};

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
  // Fecha de inicio de cada objetivo → línea de fase en el gráfico.
  const objectivePhaseLines = objList
    .filter((o) => o.startDate)
    .map((o) => ({ ...o, anchor: phaseAnchorDate(dates, o.startDate as string) }))
    .filter((o): o is typeof o & { anchor: string } => o.anchor !== null);
  const phaseAnchors = phaseLines.map((p) => p.anchor);
  const aimLines = targetLines
    .map((o) => ({ o, aim: computeAimLine(dates, data, phaseAnchors, o.targetValue) }))
    .filter((x): x is { o: typeof x.o; aim: NonNullable<typeof x.aim> } => x.aim !== null);
  const masteredLines = objList
    .filter((o) => o.state === "mastered" && o.masteredAt)
    .map((o) => ({ ...o, anchor: phaseAnchorDate(dates, o.masteredAt as string) }))
    .filter((o): o is typeof o & { anchor: string } => o.anchor !== null);

  const Chart = variant === "bar" ? BarChart : LineChart;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <Chart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 8 }}>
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
        <Tooltip
          contentStyle={{ fontSize: 12 }}
          labelStyle={{ fontWeight: 600 }}
          formatter={(v) => (typeof v === "number" ? v.toFixed(2) : String(v))}
        />
        {phaseLines.map((p) => (
          <ReferenceLine
            key={p.id}
            x={p.anchor}
            stroke="hsl(var(--muted-foreground))"
            strokeDasharray="4 4"
            label={{ value: p.name, position: "top", fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
          />
        ))}
        {objectivePhaseLines.map((o) => (
          <ReferenceLine
            key={`op-${o.id}`}
            x={o.anchor}
            stroke="hsl(var(--muted-foreground))"
            strokeDasharray="4 4"
            label={{ value: o.name, position: "top", fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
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
          <Line
            type="linear"
            dataKey="value"
            stroke="hsl(var(--primary))"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
        )}
      </Chart>
    </ResponsiveContainer>
  );
}
