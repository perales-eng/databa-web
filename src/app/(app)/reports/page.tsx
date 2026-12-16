import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { requireOrganization } from "@/lib/auth-helpers";
import { loadReportData, listPhasesForMethods, listObjectivesForMethods, listGoalMembership, listGoalsForStudent, listObjectivesForStudent, type ReportFilters, type GoalDTO } from "@/server/queries-reports";
import {
  filterMeasurements,
  filterOpportunities,
  filterTemporal,
  groupByStudent,
  groupByMethod,
  orgKpis,
  summarizeMeasurementByMethod,
  trendByMethodSeries,
  trendMeasurement,
  trendOpportunity,
  trendTemporal,
} from "@/lib/reports/aggregations";
import { ReportFilters as Filters } from "./_components/report-filters";
import { GoalSummary } from "./_components/goal-summary";
import { ReportTabs, type ReportTab } from "./_components/tabs";
import { TrendChart } from "./_components/trend-chart";
import { MultiTrendChart } from "./_components/multi-trend-chart";
import { PhaseManager } from "./_components/phase-manager";
import { ObjectiveProgress } from "./_components/objective-progress";
import { deriveObjectiveStates, deriveStudentObjectiveStates } from "@/lib/reports/objectives";

type SearchParams = {
  tab?: string;
  from?: string;
  to?: string;
  studentId?: string;
  behaviorMethodId?: string;
};

function parseDate(s: string | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s + "T00:00:00Z");
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseEndDate(s: string | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s + "T23:59:59.999Z");
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtHours(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

const METHOD_LABELS: Record<string, string> = {
  FREQUENCY: "Frecuencia",
  DURATION: "Duración",
  LATENCY: "Latencia",
  INTENSITY: "Intensidad",
  PERCENTAGE_OPPORTUNITY: "Oportunidades",
  TEMPORAL_SAMPLING: "Muestreo temporal",
  EVENT_SAMPLING: "Registro de eventos",
  ANECDOTAL: "Anecdótico",
  ABC: "ABC",
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { organization } = await requireOrganization();
  const sp = await searchParams;
  const tab = (sp.tab as ReportTab) || "general";

  const filters: ReportFilters = {
    from: parseDate(sp.from),
    to: parseEndDate(sp.to),
    studentId: sp.studentId || null,
    behaviorMethodId: sp.behaviorMethodId || null,
  };

  const data = await loadReportData(organization.id, filters);

  const phasesByMethod = await listPhasesForMethods(
    organization.id,
    data.behaviorMethods.map((b) => b.id),
  );

  const objectivesByMethod = await listObjectivesForMethods(
    organization.id,
    data.behaviorMethods.map((b) => b.id),
  );

  // Collect distinct goalIds across all methods' objectives.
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
  // Derive state for every STO belonging to a goal (using COMPLETE membership, not just the
  // filtered methods — so the state is correct even if some methods are filtered out).
  const goalStateById = new Map<string, "pending" | "active" | "mastered">();
  for (const [gid, m] of Object.entries(goalMembership)) {
    const derived = deriveStudentObjectiveStates(
      m.objectives.map((o) => ({
        id: o.id,
        behaviorMethodId: "",
        goalId: gid,
        order: 0,
        goalOrder: o.goalOrder,
        masteredAt: o.masteredAt,
      })),
      {},
      goalModes,
    );
    for (const d of derived) goalStateById.set(d.id, d.state);
  }

  // Precompute states per method: goal-attached STOs use goalStateById, loose ones derive per method.
  type StateObj = { id: string; name: string; description: string | null; direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number; order: number; masteredAt: string | null; startDate: string | null; endDate: string | null; isLongTerm: boolean; goalId: string | null; goalName: string | null; state: "pending" | "active" | "mastered" };
  const statesByMethod: Record<string, StateObj[]> = {};
  for (const [mid, od] of Object.entries(objectivesByMethod)) {
    const loose = od.objectives.filter((o) => o.goalId == null);
    const looseStates = deriveObjectiveStates(loose, od.mode);
    const looseById = new Map(looseStates.map((s) => [s.id, s.state]));
    statesByMethod[mid] = od.objectives.map((o) => ({
      ...o,
      startDate: o.startDate,
      endDate: o.endDate,
      isLongTerm: o.isLongTerm,
      state: o.goalId != null
        ? (goalStateById.get(o.id) ?? "active" as const)
        : (looseById.get(o.id) ?? "active" as const),
    }));
  }

  // Load student goals/objectives only when a single student is filtered.
  const studentGoals: GoalDTO[] = filters.studentId
    ? await listGoalsForStudent(organization.id, filters.studentId)
    : [];
  const studentObjs = filters.studentId
    ? await listObjectivesForStudent(organization.id, filters.studentId)
    : [];
  const masteredByObjectiveId: Record<string, string | null> = Object.fromEntries(
    studentObjs.map((o) => [o.id, o.masteredAt]),
  );

  const measurements = filterMeasurements(data.measurements, filters);
  const opportunities = filterOpportunities(data.opportunities, filters);
  const temporal = filterTemporal(data.temporal, filters);

  const baseParams = new URLSearchParams({
    ...(sp.from ? { from: sp.from } : {}),
    ...(sp.to ? { to: sp.to } : {}),
    ...(sp.studentId ? { studentId: sp.studentId } : {}),
    ...(sp.behaviorMethodId ? { behaviorMethodId: sp.behaviorMethodId } : {}),
  });

  const csvParams = new URLSearchParams(baseParams);
  csvParams.set("tab", tab);
  const csvHref = `/reports/export.csv?${csvParams.toString()}`;
  const pdfHrefBase = `/reports/export.pdf?${baseParams.toString()}`;

  return (
    <div className="space-y-6">
      <div className="mb-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-ink/55">
          Análisis · Evidencia
        </span>
        <h1 className="mt-3 font-display text-[clamp(2rem,3.6vw,3rem)] font-light leading-[1.05] tracking-[-0.02em]">
          Reportes.
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] text-ink/65">
          Vista cruzada de la actividad de medición de tu organización.
        </p>
      </div>

      <Suspense fallback={null}>
        <Filters
          students={data.students.map((s) => ({ id: s.id, label: s.name }))}
          behaviorMethods={data.behaviorMethods.map((b) => ({
            id: b.id,
            label: `${b.behaviorName} · ${METHOD_LABELS[b.methodType] ?? b.methodType}`,
          }))}
          csvHref={csvHref}
          pdfHrefBase={pdfHrefBase}
        />
      </Suspense>

      <ReportTabs current={tab} params={baseParams} />

      {tab === "general" ? (
        <GeneralTab
          measurements={measurements}
          opportunities={opportunities}
          temporal={temporal}
        />
      ) : tab === "student" ? (
        <StudentTab
          measurements={measurements}
          opportunities={opportunities}
          temporal={temporal}
          students={data.students}
          studentGoals={studentGoals}
          masteredByObjectiveId={masteredByObjectiveId}
        />
      ) : (
        <MethodTab
          measurements={measurements}
          opportunities={opportunities}
          temporal={temporal}
          behaviorMethods={data.behaviorMethods}
          phasesByMethod={phasesByMethod}
          objectivesByMethod={objectivesByMethod}
          statesByMethod={statesByMethod}
        />
      )}
    </div>
  );
}

function GeneralTab({
  measurements,
  opportunities,
  temporal,
}: {
  measurements: Parameters<typeof orgKpis>[0];
  opportunities: Parameters<typeof orgKpis>[1];
  temporal: Parameters<typeof orgKpis>[2];
}) {
  const k = orgKpis(measurements, opportunities, temporal);
  const trend = trendMeasurement(measurements);
  const oppTrend = trendOpportunity(opportunities);
  const tempTrend = trendTemporal(temporal);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Mediciones" value={k.totalMeasurements} />
        <Kpi label="Oportunidades" value={k.totalOpportunities} />
        <Kpi label="Muestreo temporal" value={k.totalTemporal} />
        <Kpi label="Estudiantes activos" value={k.uniqueStudents} />
        <Kpi label="Programas activos" value={k.uniqueMethods} />
        <Kpi label="Días con actividad" value={k.daysWithActivity} />
        <Kpi label="Tiempo total sesión" value={fmtHours(k.totalSessionSeconds)} />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Tendencia · mediciones (promedio diario)</CardTitle>
        </CardHeader>
        <CardContent>
          <TrendChart data={trend} variant="line" yLabel="valor" />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">% éxito · oportunidades</CardTitle>
          </CardHeader>
          <CardContent>
            <TrendChart data={oppTrend} variant="line" yLabel="%" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">% intervalos · muestreo temporal</CardTitle>
          </CardHeader>
          <CardContent>
            <TrendChart data={tempTrend} variant="line" yLabel="%" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StudentTab({
  measurements,
  opportunities,
  temporal,
  students,
  studentGoals,
  masteredByObjectiveId,
}: {
  measurements: Parameters<typeof orgKpis>[0];
  opportunities: Parameters<typeof orgKpis>[1];
  temporal: Parameters<typeof orgKpis>[2];
  students: { id: string; name: string }[];
  studentGoals: GoalDTO[];
  masteredByObjectiveId: Record<string, string | null>;
}) {
  const byMeasurement = groupByStudent(measurements);
  const byOpp = groupByStudent(opportunities);
  const byTemp = groupByStudent(temporal);

  const activeStudents = students.filter(
    (s) => byMeasurement.has(s.id) || byOpp.has(s.id) || byTemp.has(s.id),
  );

  if (activeStudents.length === 0) {
    return <EmptyState text="No hay datos para los filtros seleccionados." />;
  }

  return (
    <div className="space-y-4">
      <GoalSummary goals={studentGoals} masteredByObjectiveId={masteredByObjectiveId} />
      {activeStudents.map((s) => {
        const m = byMeasurement.get(s.id) ?? [];
        const o = byOpp.get(s.id) ?? [];
        const t = byTemp.get(s.id) ?? [];
        return (
          <Card key={s.id}>
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-base">{s.name}</CardTitle>
              <div className="flex gap-2 text-xs">
                <Badge variant="outline">{m.length} mediciones</Badge>
                <Badge variant="outline">{o.length} opp.</Badge>
                <Badge variant="outline">{t.length} muestreo</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {m.length === 0 && o.length === 0 && t.length === 0 ? (
                <EmptyState text="Sin datos cuantitativos para graficar." />
              ) : (
                <>
                  {m.length > 0 && (
                    <MultiTrendChart series={trendByMethodSeries(m)} height={180} />
                  )}
                  {o.length > 0 && (
                    <div>
                      <p className="mb-1 text-xs text-muted-foreground">% éxito · oportunidades</p>
                      <TrendChart data={trendOpportunity(o)} variant="line" height={160} yLabel="%" />
                    </div>
                  )}
                  {t.length > 0 && (
                    <div>
                      <p className="mb-1 text-xs text-muted-foreground">% intervalos · muestreo temporal</p>
                      <TrendChart data={trendTemporal(t)} variant="line" height={160} yLabel="%" />
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function MethodTab({
  measurements,
  opportunities,
  temporal,
  behaviorMethods,
  phasesByMethod,
  objectivesByMethod,
  statesByMethod,
}: {
  measurements: Parameters<typeof orgKpis>[0];
  opportunities: Parameters<typeof orgKpis>[1];
  temporal: Parameters<typeof orgKpis>[2];
  behaviorMethods: { id: string; behaviorName: string; methodType: string }[];
  phasesByMethod: Record<string, { id: string; name: string; date: string }[]>;
  objectivesByMethod: Record<string, { mode: "sequential" | "parallel"; objectives: {
    id: string; name: string; description: string | null; direction: "GTE" | "LTE";
    targetValue: number; consecutiveSessions: number; order: number; masteredAt: string | null;
    goalId: string | null; goalName: string | null;
  }[] }>;
  statesByMethod: Record<string, { id: string; name: string; description: string | null; direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number; order: number; masteredAt: string | null; startDate: string | null; endDate: string | null; isLongTerm: boolean; goalId: string | null; goalName: string | null; state: "pending" | "active" | "mastered" }[]>;
}) {
  const summary = summarizeMeasurementByMethod(measurements);
  const byMethod = groupByMethod(measurements);
  const byOppMethod = groupByMethod(opportunities);
  const byTempMethod = groupByMethod(temporal);

  if (summary.length === 0 && opportunities.length === 0 && temporal.length === 0) {
    return <EmptyState text="No hay datos para los filtros seleccionados." />;
  }

  const oppMethods = behaviorMethods.filter(
    (bm) => bm.methodType === "PERCENTAGE_OPPORTUNITY" && byOppMethod.has(bm.id),
  );
  const tempMethods = behaviorMethods.filter(
    (bm) => bm.methodType === "TEMPORAL_SAMPLING" && byTempMethod.has(bm.id),
  );

  return (
    <div className="space-y-4">
      {summary.map((s) => (
        <Card key={s.behaviorMethodId}>
          <CardHeader className="pb-2">
            <CardTitle className="text-base truncate">{s.behaviorName}</CardTitle>
            <p className="text-xs text-muted-foreground">
              {METHOD_LABELS[s.methodType] ?? s.methodType} · {s.totalRecords} registros · {s.sessions} días · promedio{" "}
              {s.average.toFixed(2)}
              {s.unit ? ` ${s.unit}` : ""}
            </p>
          </CardHeader>
          <CardContent>
            {(() => {
              const states = statesByMethod[s.behaviorMethodId] ?? [];
              const pts = trendMeasurement(byMethod.get(s.behaviorMethodId) ?? []);
              return (
                <>
                  <TrendChart
                    data={pts}
                    variant="line"
                    height={180}
                    phases={phasesByMethod[s.behaviorMethodId] ?? []}
                    objectives={states.map((o) => ({ id: o.id, name: o.name, targetValue: o.targetValue, state: o.state, masteredAt: o.masteredAt, startDate: o.startDate }))}
                  />
                  <PhaseManager behaviorMethodId={s.behaviorMethodId} phases={phasesByMethod[s.behaviorMethodId] ?? []} />
                  <ObjectiveProgress
                    objectives={states.map((o) => ({ id: o.id, name: o.name, direction: o.direction, targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions, state: o.state, masteredAt: o.masteredAt, goalName: o.goalName }))}
                    points={pts.map((p) => ({ date: p.date, value: p.value }))}
                  />
                </>
              );
            })()}
          </CardContent>
        </Card>
      ))}

      {oppMethods.map((bm) => (
        <Card key={bm.id}>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{bm.behaviorName}</CardTitle>
            <p className="text-xs text-muted-foreground">Oportunidades · % éxito</p>
          </CardHeader>
          <CardContent>
            {(() => {
              const states = statesByMethod[bm.id] ?? [];
              const pts = trendOpportunity(byOppMethod.get(bm.id) ?? []);
              return (
                <>
                  <TrendChart
                    data={pts}
                    variant="line"
                    height={180}
                    yLabel="%"
                    phases={phasesByMethod[bm.id] ?? []}
                    objectives={states.map((o) => ({ id: o.id, name: o.name, targetValue: o.targetValue, state: o.state, masteredAt: o.masteredAt, startDate: o.startDate }))}
                  />
                  <PhaseManager behaviorMethodId={bm.id} phases={phasesByMethod[bm.id] ?? []} />
                  <ObjectiveProgress
                    objectives={states.map((o) => ({ id: o.id, name: o.name, direction: o.direction, targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions, state: o.state, masteredAt: o.masteredAt, goalName: o.goalName }))}
                    points={pts.map((p) => ({ date: p.date, value: p.value }))}
                  />
                </>
              );
            })()}
          </CardContent>
        </Card>
      ))}

      {tempMethods.map((bm) => (
        <Card key={bm.id}>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{bm.behaviorName}</CardTitle>
            <p className="text-xs text-muted-foreground">Muestreo temporal · % intervalos</p>
          </CardHeader>
          <CardContent>
            {(() => {
              const states = statesByMethod[bm.id] ?? [];
              const pts = trendTemporal(byTempMethod.get(bm.id) ?? []);
              return (
                <>
                  <TrendChart
                    data={pts}
                    variant="line"
                    height={180}
                    yLabel="%"
                    phases={phasesByMethod[bm.id] ?? []}
                    objectives={states.map((o) => ({ id: o.id, name: o.name, targetValue: o.targetValue, state: o.state, masteredAt: o.masteredAt, startDate: o.startDate }))}
                  />
                  <PhaseManager behaviorMethodId={bm.id} phases={phasesByMethod[bm.id] ?? []} />
                  <ObjectiveProgress
                    objectives={states.map((o) => ({ id: o.id, name: o.name, direction: o.direction, targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions, state: o.state, masteredAt: o.masteredAt, goalName: o.goalName }))}
                    points={pts.map((p) => ({ date: p.date, value: p.value }))}
                  />
                </>
              );
            })()}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex h-40 items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground">
      {text}
    </div>
  );
}
