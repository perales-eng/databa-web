import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const m = {
    behaviorMethod: { findFirst: vi.fn() },
    phase: { create: vi.fn(), update: vi.fn(), findFirst: vi.fn(), delete: vi.fn() },
  };
  return { mockDb: m };
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth-helpers", () => ({
  requireOrganization: vi.fn(async () => ({
    user: { id: "user-1" },
    organization: { id: "org-1", name: "Org" },
    role: "OWNER",
  })),
}));

import { createPhase, deletePhase } from "@/server/phases";

beforeEach(() => vi.clearAllMocks());

describe("createPhase", () => {
  it("crea la fase si el método pertenece a la organización", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({ id: "bm-1" });
    mockDb.phase.create.mockResolvedValueOnce({ id: "ph-1" });

    const res = await createPhase({ behaviorMethodId: "bm-1", name: "Intervención", startDate: "2026-06-01" });

    expect(res).toEqual({ ok: true, id: "ph-1" });
    expect(mockDb.behaviorMethod.findFirst).toHaveBeenCalledWith({
      where: { id: "bm-1", organizationId: "org-1" },
    });
    expect(mockDb.phase.create).toHaveBeenCalledWith({
      data: { behaviorMethodId: "bm-1", name: "Intervención", startDate: new Date("2026-06-01T00:00:00.000Z") },
    });
  });

  it("rechaza si el método no pertenece a la organización", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce(null);
    const res = await createPhase({ behaviorMethodId: "bm-x", name: "Intervención", startDate: "2026-06-01" });
    expect(res).toEqual({ ok: false, error: "Objetivo a largo plazo no encontrado" });
    expect(mockDb.phase.create).not.toHaveBeenCalled();
  });

  it("rechaza nombre vacío", async () => {
    const res = await createPhase({ behaviorMethodId: "bm-1", name: "  ", startDate: "2026-06-01" });
    expect(res.ok).toBe(false);
    expect(mockDb.phase.create).not.toHaveBeenCalled();
  });
});

describe("deletePhase", () => {
  it("borra si la fase pertenece a la organización", async () => {
    mockDb.phase.findFirst.mockResolvedValueOnce({ id: "ph-1" });
    mockDb.phase.delete.mockResolvedValueOnce({ id: "ph-1" });
    const res = await deletePhase("ph-1");
    expect(res).toEqual({ ok: true });
    expect(mockDb.phase.findFirst).toHaveBeenCalledWith({
      where: { id: "ph-1", behaviorMethod: { organizationId: "org-1" } },
    });
    expect(mockDb.phase.delete).toHaveBeenCalledWith({ where: { id: "ph-1" } });
  });

  it("rechaza si la fase no es de la organización", async () => {
    mockDb.phase.findFirst.mockResolvedValueOnce(null);
    const res = await deletePhase("ph-x");
    expect(res).toEqual({ ok: false, error: "Fase no encontrada" });
    expect(mockDb.phase.delete).not.toHaveBeenCalled();
  });
});
