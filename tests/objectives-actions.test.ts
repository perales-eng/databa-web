import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const m = {
    behaviorMethod: { findFirst: vi.fn() },
    objective: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), aggregate: vi.fn(), updateMany: vi.fn() },
  };
  return { mockDb: m };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth-helpers", () => ({
  requireOrganization: vi.fn(async () => ({ user: { id: "u1" }, organization: { id: "org-1" }, role: "OWNER" })),
}));

import { createObjective, markObjectiveMastered, deleteObjective } from "@/server/objectives";

beforeEach(() => vi.clearAllMocks());

describe("createObjective", () => {
  it("crea si el método es de la org (order = max+1)", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({ id: "bm-1" });
    mockDb.objective.aggregate.mockResolvedValueOnce({ _max: { order: 2 } });
    mockDb.objective.create.mockResolvedValueOnce({ id: "ob-1" });
    const res = await createObjective({ behaviorMethodId: "bm-1", name: "80% tacto", direction: "GTE", targetValue: 80, consecutiveSessions: 3 });
    expect(res).toEqual({ ok: true, id: "ob-1" });
    expect(mockDb.objective.create).toHaveBeenCalledWith({
      data: { behaviorMethodId: "bm-1", name: "80% tacto", description: null, direction: "GTE", targetValue: 80, consecutiveSessions: 3, order: 3 },
    });
  });
  it("rechaza si el método no es de la org", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce(null);
    const res = await createObjective({ behaviorMethodId: "x", name: "n", direction: "GTE", targetValue: 80, consecutiveSessions: 3 });
    expect(res).toEqual({ ok: false, error: "Objetivo a largo plazo no encontrado" });
    expect(mockDb.objective.create).not.toHaveBeenCalled();
  });
  it("rechaza nombre vacío", async () => {
    const res = await createObjective({ behaviorMethodId: "bm-1", name: "  ", direction: "GTE", targetValue: 80, consecutiveSessions: 3 });
    expect(res.ok).toBe(false);
  });
});

describe("markObjectiveMastered", () => {
  it("marca dominado si el objetivo es de la org", async () => {
    mockDb.objective.findFirst.mockResolvedValueOnce({ id: "ob-1" });
    mockDb.objective.update.mockResolvedValueOnce({ id: "ob-1" });
    const res = await markObjectiveMastered("ob-1", "2026-05-20");
    expect(res).toEqual({ ok: true });
    expect(mockDb.objective.findFirst).toHaveBeenCalledWith({ where: { id: "ob-1", behaviorMethod: { organizationId: "org-1" } } });
    expect(mockDb.objective.update).toHaveBeenCalledWith({ where: { id: "ob-1" }, data: { masteredAt: new Date("2026-05-20T00:00:00.000Z") } });
  });
  it("rechaza si no es de la org", async () => {
    mockDb.objective.findFirst.mockResolvedValueOnce(null);
    const res = await markObjectiveMastered("x", "2026-05-20");
    expect(res).toEqual({ ok: false, error: "Objetivo no encontrado" });
    expect(mockDb.objective.update).not.toHaveBeenCalled();
  });
});

describe("deleteObjective", () => {
  it("borra si es de la org", async () => {
    mockDb.objective.findFirst.mockResolvedValueOnce({ id: "ob-1" });
    mockDb.objective.delete.mockResolvedValueOnce({ id: "ob-1" });
    const res = await deleteObjective("ob-1");
    expect(res).toEqual({ ok: true });
    expect(mockDb.objective.delete).toHaveBeenCalledWith({ where: { id: "ob-1" } });
  });
});
