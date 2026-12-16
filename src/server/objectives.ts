"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/auth-helpers";

export type ObjResult = { ok: true; id: string } | { ok: false; error: string };
export type ObjOkResult = { ok: true } | { ok: false; error: string };

const bodySchema = z.object({
  name: z.string().trim().min(1, "El nombre es requerido").max(80),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  direction: z.enum(["GTE", "LTE"]),
  targetValue: z.coerce.number().finite(),
  consecutiveSessions: z.coerce.number().int().min(1).max(20),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  isLongTerm: z.boolean().optional(),
});

async function ownsMethod(organizationId: string, behaviorMethodId: string) {
  return db.behaviorMethod.findFirst({ where: { id: behaviorMethodId, organizationId } });
}
async function ownsObjective(organizationId: string, id: string) {
  return db.objective.findFirst({ where: { id, behaviorMethod: { organizationId } } });
}
function toDate(d: string): Date {
  return new Date(`${d}T00:00:00.000Z`);
}

export async function createObjective(input: {
  behaviorMethodId: string;
  name: string;
  description?: string;
  direction: "GTE" | "LTE";
  targetValue: number;
  consecutiveSessions: number;
  startDate?: string;
  endDate?: string;
  isLongTerm?: boolean;
}): Promise<ObjResult> {
  const { organization } = await requireOrganization();
  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (!(await ownsMethod(organization.id, input.behaviorMethodId))) return { ok: false, error: "Objetivo a largo plazo no encontrado" };

  const max = await db.objective.aggregate({ where: { behaviorMethodId: input.behaviorMethodId }, _max: { order: true } });
  const obj = await db.objective.create({
    data: {
      behaviorMethodId: input.behaviorMethodId,
      name: parsed.data.name,
      description: parsed.data.description ? parsed.data.description : null,
      direction: parsed.data.direction,
      targetValue: parsed.data.targetValue,
      consecutiveSessions: parsed.data.consecutiveSessions,
      startDate: parsed.data.startDate ? toDate(parsed.data.startDate) : null,
      endDate: parsed.data.endDate ? toDate(parsed.data.endDate) : null,
      isLongTerm: parsed.data.isLongTerm ?? false,
      order: (max._max.order ?? -1) + 1,
    },
  });
  revalidatePath("/reports");
  return { ok: true, id: obj.id };
}

export async function updateObjective(
  id: string,
  input: { name: string; description?: string; direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number; startDate?: string; endDate?: string; isLongTerm?: boolean },
): Promise<ObjOkResult> {
  const { organization } = await requireOrganization();
  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (!(await ownsObjective(organization.id, id))) return { ok: false, error: "Objetivo no encontrado" };
  await db.objective.update({
    where: { id },
    data: {
      name: parsed.data.name,
      description: parsed.data.description ? parsed.data.description : null,
      direction: parsed.data.direction,
      targetValue: parsed.data.targetValue,
      consecutiveSessions: parsed.data.consecutiveSessions,
      startDate: parsed.data.startDate ? toDate(parsed.data.startDate) : null,
      endDate: parsed.data.endDate ? toDate(parsed.data.endDate) : null,
      isLongTerm: parsed.data.isLongTerm ?? false,
    },
  });
  revalidatePath("/reports");
  return { ok: true };
}

export async function deleteObjective(id: string): Promise<ObjOkResult> {
  const { organization } = await requireOrganization();
  if (!(await ownsObjective(organization.id, id))) return { ok: false, error: "Objetivo no encontrado" };
  await db.objective.delete({ where: { id } });
  revalidatePath("/reports");
  return { ok: true };
}

export async function markObjectiveMastered(id: string, masteredDate: string): Promise<ObjOkResult> {
  const { organization } = await requireOrganization();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(masteredDate)) return { ok: false, error: "Fecha inválida" };
  if (!(await ownsObjective(organization.id, id))) return { ok: false, error: "Objetivo no encontrado" };
  await db.objective.update({ where: { id }, data: { masteredAt: toDate(masteredDate) } });
  revalidatePath("/reports");
  return { ok: true };
}

export async function setObjectivesMode(behaviorMethodId: string, mode: "sequential" | "parallel"): Promise<ObjOkResult> {
  const { organization } = await requireOrganization();
  if (mode !== "sequential" && mode !== "parallel") return { ok: false, error: "Modo inválido" };
  if (!(await ownsMethod(organization.id, behaviorMethodId))) return { ok: false, error: "Objetivo a largo plazo no encontrado" };
  await db.behaviorMethod.update({ where: { id: behaviorMethodId }, data: { objectivesMode: mode } });
  revalidatePath("/reports");
  return { ok: true };
}

const orderedIdsSchema = z.array(z.string().min(1)).min(1);

export async function reorderObjectives(behaviorMethodId: string, orderedIds: string[]): Promise<ObjOkResult> {
  const { organization } = await requireOrganization();
  const parsed = orderedIdsSchema.safeParse(orderedIds);
  if (!parsed.success) return { ok: false, error: "Orden inválido" };
  if (!(await ownsMethod(organization.id, behaviorMethodId))) return { ok: false, error: "Objetivo a largo plazo no encontrado" };
  await db.$transaction(
    orderedIds.map((id, i) =>
      db.objective.updateMany({ where: { id, behaviorMethodId }, data: { order: i } }),
    ),
  );
  revalidatePath("/reports");
  return { ok: true };
}
