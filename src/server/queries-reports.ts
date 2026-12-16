import { db } from "@/lib/db";
import type { MeasurementMethodType } from "@prisma/client";
import type {
  MeasurementRow,
  OpportunityRow,
  TemporalSamplingRow,
} from "@/lib/reports/aggregations";

export type ReportFilters = {
  from?: Date | null;
  to?: Date | null;
  studentId?: string | null;
  behaviorMethodId?: string | null;
  methodType?: MeasurementMethodType | null;
};

function buildWhere(organizationId: string, f: ReportFilters) {
  return {
    organizationId,
    ...(f.studentId
      ? { OR: [{ studentId: f.studentId }, { session: { studentId: f.studentId } }] }
      : {}),
    ...(f.behaviorMethodId ? { behaviorMethodId: f.behaviorMethodId } : {}),
    ...(f.from || f.to
      ? {
          measurementDate: {
            ...(f.from ? { gte: f.from } : {}),
            ...(f.to ? { lte: f.to } : {}),
          },
        }
      : {}),
  };
}

export type ReportData = {
  measurements: (MeasurementRow & { studentName: string; sessionId: string })[];
  opportunities: (OpportunityRow & { studentName: string })[];
  temporal: (TemporalSamplingRow & { studentName: string })[];
  students: { id: string; name: string }[];
  behaviorMethods: { id: string; behaviorName: string; methodType: MeasurementMethodType }[];
};

export async function loadReportData(
  organizationId: string,
  f: ReportFilters,
): Promise<ReportData> {
  // MeasurementResult no tiene studentId propio — viene por session.studentId.
  const measurementWhere = {
    organizationId,
    ...(f.behaviorMethodId ? { behaviorMethodId: f.behaviorMethodId } : {}),
    ...(f.methodType ? { methodType: f.methodType } : {}),
    ...(f.studentId ? { session: { studentId: f.studentId } } : {}),
    ...(f.from || f.to
      ? {
          measurementDate: {
            ...(f.from ? { gte: f.from } : {}),
            ...(f.to ? { lte: f.to } : {}),
          },
        }
      : {}),
  };

  const sharedWhere = buildWhere(organizationId, { ...f, methodType: null });

  const [measurements, opportunities, temporal, students, behaviorMethods] = await Promise.all([
    db.measurementResult.findMany({
      where: measurementWhere,
      orderBy: { measurementDate: "asc" },
      include: { session: { select: { studentId: true, student: { select: { name: true } } } } },
    }),
    db.opportunityResult.findMany({
      where: sharedWhere,
      orderBy: { measurementDate: "asc" },
      include: { session: { select: { student: { select: { name: true } } } } },
    }),
    db.temporalSamplingResult.findMany({
      where: sharedWhere,
      orderBy: { measurementDate: "asc" },
      include: { session: { select: { student: { select: { name: true } } } } },
    }),
    db.student.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    db.behaviorMethod.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, behaviorName: true, methodType: true },
    }),
  ]);

  return {
    measurements: measurements.map((r) => ({
      id: r.id,
      behaviorMethodId: r.behaviorMethodId,
      studentId: r.session.studentId,
      methodType: r.methodType,
      behaviorName: r.behaviorName,
      resultValue: r.resultValue,
      resultUnit: r.resultUnit,
      measurementDate: r.measurementDate,
      sessionDurationSec: r.sessionDurationSec,
      sessionId: r.sessionId,
      studentName: r.session.student.name,
    })),
    opportunities: opportunities.map((r) => ({
      id: r.id,
      behaviorMethodId: r.behaviorMethodId,
      studentId: r.studentId,
      totalOpportunities: r.totalOpportunities,
      successfulOpportunities: r.successfulOpportunities,
      successPercentage: r.successPercentage,
      measurementDate: r.measurementDate,
      studentName: r.session.student.name,
    })),
    temporal: temporal.map((r) => ({
      id: r.id,
      behaviorMethodId: r.behaviorMethodId,
      studentId: r.studentId,
      totalIntervals: r.totalIntervals,
      markedIntervals: r.markedIntervals,
      markedPercentage: r.markedPercentage,
      measurementDate: r.measurementDate,
      studentName: r.session.student.name,
    })),
    students,
    behaviorMethods,
  };
}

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

export type ObjectiveDTO = {
  id: string; name: string; description: string | null;
  direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number;
  order: number; masteredAt: string | null; // YYYY-MM-DD
  startDate: string | null; endDate: string | null; isLongTerm: boolean; // fechas YYYY-MM-DD
  goalId: string | null; goalName: string | null;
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
        select: { id: true, name: true, description: true, direction: true, targetValue: true, consecutiveSessions: true, order: true, masteredAt: true, startDate: true, endDate: true, isLongTerm: true, goalId: true, goal: { select: { name: true } } },
      },
    },
  });
  const out: Record<string, { mode: "sequential" | "parallel"; objectives: ObjectiveDTO[] }> = {};
  for (const m of methods) {
    out[m.id] = {
      mode: m.objectivesMode === "sequential" ? "sequential" : "parallel",
      objectives: m.objectives.map((o) => ({
        id: o.id, name: o.name, description: o.description,
        direction: o.direction, targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions,
        order: o.order, masteredAt: o.masteredAt ? o.masteredAt.toISOString().slice(0, 10) : null,
        startDate: o.startDate ? o.startDate.toISOString().slice(0, 10) : null,
        endDate: o.endDate ? o.endDate.toISOString().slice(0, 10) : null,
        isLongTerm: o.isLongTerm,
        goalId: o.goalId, goalName: o.goal?.name ?? null,
      })),
    };
  }
  return out;
}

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
      consecutiveSessions: true, order: true, masteredAt: true, startDate: true, endDate: true,
      isLongTerm: true, goalId: true, goalOrder: true,
      behaviorMethod: { select: { id: true, behaviorName: true, methodType: true } },
    },
  });
  return objs.map((o) => ({
    id: o.id, name: o.name, description: o.description, direction: o.direction,
    targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions, order: o.order,
    masteredAt: o.masteredAt ? o.masteredAt.toISOString().slice(0, 10) : null,
    startDate: o.startDate ? o.startDate.toISOString().slice(0, 10) : null,
    endDate: o.endDate ? o.endDate.toISOString().slice(0, 10) : null,
    isLongTerm: o.isLongTerm,
    goalId: o.goalId, goalOrder: o.goalOrder,
    behaviorMethodId: o.behaviorMethod.id, behaviorName: o.behaviorMethod.behaviorName,
    methodType: o.behaviorMethod.methodType,
    goalName: null,
  }));
}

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
