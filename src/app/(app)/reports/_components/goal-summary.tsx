import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { GoalDTO } from "@/server/queries-reports";
import { goalProgress } from "@/lib/reports/objectives";

export function GoalSummary({
  goals,
  masteredByObjectiveId,
}: {
  goals: GoalDTO[];
  // masteredAt (string|null) of each STO, indexed by its id, to calculate progress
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
