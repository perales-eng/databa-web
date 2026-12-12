"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/auth-helpers";

export type GoalResult = { ok: true; id: string } | { ok: false; error: string };
export type GoalOkResult = { ok: true } | { ok: false; error: string };

const bodySchema = z.object({
  name: z.string().trim().min(1, "El nombre es requerido").max(100),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
});
const modeSchema = z.enum(["sequential", "parallel"]);
const orderedIdsSchema = z.array(z.string().min(1)).min(1);

async function ownsStudent(organizationId: string, studentId: string) {
  return db.student.findFirst({ where: { id: studentId, organizationId, deletedAt: null } });
}
async function ownsGoal(organizationId: string, id: string) {
  return db.goal.findFirst({ where: { id, student: { organizationId } }, select: { id: true, studentId: true } });
}
function toDate(d: string): Date {
  return new Date(`${d}T00:00:00.000Z`);
}
function profilePath(studentId: string) {
  return `/students/${studentId}`;
}

export async function createGoal(input: {
  studentId: string; name: string; description?: string; targetDate?: string; mode: "sequential" | "parallel";
}): Promise<GoalResult> {
  const { organization } = await requireOrganization();
  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (!modeSchema.safeParse(input.mode).success) return { ok: false, error: "Modo inválido" };
  if (!(await ownsStudent(organization.id, input.studentId))) return { ok: false, error: "Estudiante no encontrado" };

  const max = await db.goal.aggregate({ where: { studentId: input.studentId }, _max: { order: true } });
  const goal = await db.goal.create({
    data: {
      studentId: input.studentId,
      name: parsed.data.name,
      description: parsed.data.description ? parsed.data.description : null,
      targetDate: parsed.data.targetDate ? toDate(parsed.data.targetDate) : null,
      mode: input.mode,
      order: (max._max.order ?? -1) + 1,
    },
  });
  revalidatePath(profilePath(input.studentId));
  revalidatePath("/reports");
  return { ok: true, id: goal.id };
}

export async function updateGoal(
  id: string,
  input: { name: string; description?: string; targetDate?: string },
): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const goal = await ownsGoal(organization.id, id);
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  await db.goal.update({
    where: { id },
    data: {
      name: parsed.data.name,
      description: parsed.data.description ? parsed.data.description : null,
      targetDate: parsed.data.targetDate ? toDate(parsed.data.targetDate) : null,
    },
  });
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function setGoalMode(id: string, mode: "sequential" | "parallel"): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  if (!modeSchema.safeParse(mode).success) return { ok: false, error: "Modo inválido" };
  const goal = await ownsGoal(organization.id, id);
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  await db.goal.update({ where: { id }, data: { mode } });
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function deleteGoal(id: string): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  const goal = await ownsGoal(organization.id, id);
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  await db.goal.delete({ where: { id } });
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function reorderGoals(studentId: string, orderedIds: string[]): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  if (!orderedIdsSchema.safeParse(orderedIds).success) return { ok: false, error: "Orden inválido" };
  if (!(await ownsStudent(organization.id, studentId))) return { ok: false, error: "Estudiante no encontrado" };
  await db.$transaction(
    orderedIds.map((id, i) => db.goal.updateMany({ where: { id, studentId }, data: { order: i } })),
  );
  revalidatePath(profilePath(studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function assignObjectiveToGoal(objectiveId: string, goalId: string): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  const goal = await db.goal.findFirst({
    where: { id: goalId, student: { organizationId: organization.id } },
    select: { id: true, studentId: true },
  });
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  const obj = await db.objective.findFirst({
    where: { id: objectiveId, behaviorMethod: { organizationId: organization.id, studentId: goal.studentId } },
    select: { id: true },
  });
  if (!obj) return { ok: false, error: "Objetivo no encontrado o de otro estudiante" };
  const max = await db.objective.aggregate({ where: { goalId }, _max: { goalOrder: true } });
  await db.objective.update({ where: { id: objectiveId }, data: { goalId, goalOrder: (max._max.goalOrder ?? -1) + 1 } });
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function unassignObjective(objectiveId: string): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  const obj = await db.objective.findFirst({
    where: { id: objectiveId, behaviorMethod: { organizationId: organization.id } },
    select: { id: true, behaviorMethod: { select: { studentId: true } } },
  });
  if (!obj) return { ok: false, error: "Objetivo no encontrado" };
  await db.objective.update({ where: { id: objectiveId }, data: { goalId: null } });
  revalidatePath(profilePath(obj.behaviorMethod.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function reorderGoalObjectives(goalId: string, orderedObjectiveIds: string[]): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  if (!orderedIdsSchema.safeParse(orderedObjectiveIds).success) return { ok: false, error: "Orden inválido" };
  const goal = await ownsGoal(organization.id, goalId);
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  await db.$transaction(
    orderedObjectiveIds.map((id, i) => db.objective.updateMany({ where: { id, goalId }, data: { goalOrder: i } })),
  );
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}

export async function markGoalMastered(goalId: string, masteredDate: string): Promise<GoalOkResult> {
  const { organization } = await requireOrganization();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(masteredDate)) return { ok: false, error: "Fecha inválida" };
  const goal = await ownsGoal(organization.id, goalId);
  if (!goal) return { ok: false, error: "Objetivo de largo plazo no encontrado" };
  await db.goal.update({ where: { id: goalId }, data: { masteredAt: toDate(masteredDate) } });
  revalidatePath(profilePath(goal.studentId));
  revalidatePath("/reports");
  return { ok: true };
}
