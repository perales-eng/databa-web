"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/auth-helpers";

export type PhaseResult = { ok: true; id: string } | { ok: false; error: string };
export type PhaseOkResult = { ok: true } | { ok: false; error: string };

const phaseSchema = z.object({
  behaviorMethodId: z.string().min(1),
  name: z.string().trim().min(1, "El nombre es requerido").max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
});

function toDate(d: string): Date {
  return new Date(`${d}T00:00:00.000Z`);
}

export async function createPhase(input: {
  behaviorMethodId: string;
  name: string;
  startDate: string;
}): Promise<PhaseResult> {
  const { organization } = await requireOrganization();
  const parsed = phaseSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const method = await db.behaviorMethod.findFirst({
    where: { id: parsed.data.behaviorMethodId, organizationId: organization.id },
  });
  if (!method) return { ok: false, error: "Objetivo a largo plazo no encontrado" };

  const phase = await db.phase.create({
    data: {
      behaviorMethodId: parsed.data.behaviorMethodId,
      name: parsed.data.name,
      startDate: toDate(parsed.data.startDate),
    },
  });
  revalidatePath("/reports");
  return { ok: true, id: phase.id };
}

export async function updatePhase(
  id: string,
  input: { name: string; startDate: string },
): Promise<PhaseOkResult> {
  const { organization } = await requireOrganization();
  const parsed = phaseSchema.omit({ behaviorMethodId: true }).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const existing = await db.phase.findFirst({
    where: { id, behaviorMethod: { organizationId: organization.id } },
  });
  if (!existing) return { ok: false, error: "Fase no encontrada" };

  await db.phase.update({
    where: { id },
    data: { name: parsed.data.name, startDate: toDate(parsed.data.startDate) },
  });
  revalidatePath("/reports");
  return { ok: true };
}

export async function deletePhase(id: string): Promise<PhaseOkResult> {
  const { organization } = await requireOrganization();
  const existing = await db.phase.findFirst({
    where: { id, behaviorMethod: { organizationId: organization.id } },
  });
  if (!existing) return { ok: false, error: "Fase no encontrada" };

  await db.phase.delete({ where: { id } });
  revalidatePath("/reports");
  return { ok: true };
}
