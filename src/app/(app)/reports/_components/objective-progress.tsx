"use client";

import * as React from "react";
import { mutate } from "@/lib/offline-client";
import { markObjectiveMastered } from "@/server/objectives";
import { evaluateMastery } from "@/lib/reports/objectives";

type Obj = {
  id: string; name: string; direction: "GTE" | "LTE"; targetValue: number;
  consecutiveSessions: number; state: "pending" | "active" | "mastered"; masteredAt: string | null;
  goalName?: string | null;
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
              {o.name}
              {o.goalName ? <span className="ml-1 rounded bg-muted px-1 text-[10px] text-muted-foreground">LTG: {o.goalName}</span> : null}
              : {o.direction === "GTE" ? "≥" : "≤"} {o.targetValue} · {Math.min(streak, o.consecutiveSessions)}/{o.consecutiveSessions} sesiones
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
        <div key={o.id} className="text-muted-foreground">
          ✓ {o.name}
          {o.goalName ? <span className="ml-1 rounded bg-muted px-1 text-[10px]">LTG: {o.goalName}</span> : null}
          {" "}· dominado {o.masteredAt}
        </div>
      ))}
    </div>
  );
}
