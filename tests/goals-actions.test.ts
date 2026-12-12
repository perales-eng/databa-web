import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const m = {
    student: { findFirst: vi.fn() },
    goal: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), aggregate: vi.fn() },
    objective: { findFirst: vi.fn(), update: vi.fn(), aggregate: vi.fn() },
  };
  return { mockDb: m };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth-helpers", () => ({
  requireOrganization: vi.fn(async () => ({
    user: { id: "u1", email: "u@e.com", name: "U", memberships: [] },
    organization: { id: "org-1", name: "Org", slug: "org" },
    role: "OWNER",
  })),
}));

import { createGoal, assignObjectiveToGoal } from "@/server/goals";

beforeEach(() => vi.clearAllMocks());

describe("createGoal", () => {
  it("rechaza si el estudiante no es de la org", async () => {
    mockDb.student.findFirst.mockResolvedValueOnce(null);
    const r = await createGoal({ studentId: "s-x", name: "Comunicación", mode: "parallel" });
    expect(r).toEqual({ ok: false, error: "Estudiante no encontrado" });
    expect(mockDb.goal.create).not.toHaveBeenCalled();
  });

  it("crea con order = max+1 cuando el estudiante es de la org", async () => {
    mockDb.student.findFirst.mockResolvedValueOnce({ id: "s-1" });
    mockDb.goal.aggregate.mockResolvedValueOnce({ _max: { order: 2 } });
    mockDb.goal.create.mockResolvedValueOnce({ id: "g-1" });
    const r = await createGoal({ studentId: "s-1", name: "Comunicación", mode: "parallel" });
    expect(r).toEqual({ ok: true, id: "g-1" });
    expect(mockDb.goal.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ studentId: "s-1", order: 3, mode: "parallel" }) }),
    );
  });
});

describe("assignObjectiveToGoal", () => {
  it("rechaza asignar un STO de OTRO estudiante", async () => {
    mockDb.goal.findFirst.mockResolvedValueOnce({ id: "g-1", studentId: "s-1" });
    mockDb.objective.findFirst.mockResolvedValueOnce(null);
    const r = await assignObjectiveToGoal("obj-x", "g-1");
    expect(r).toEqual({ ok: false, error: "Objetivo no encontrado o de otro estudiante" });
    expect(mockDb.objective.update).not.toHaveBeenCalled();
  });

  it("asigna con goalOrder = max+1", async () => {
    mockDb.goal.findFirst.mockResolvedValueOnce({ id: "g-1", studentId: "s-1" });
    mockDb.objective.findFirst.mockResolvedValueOnce({ id: "obj-1" });
    mockDb.objective.aggregate.mockResolvedValueOnce({ _max: { goalOrder: 0 } });
    mockDb.objective.update.mockResolvedValueOnce({ id: "obj-1" });
    const r = await assignObjectiveToGoal("obj-1", "g-1");
    expect(r).toEqual({ ok: true });
    expect(mockDb.objective.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "obj-1" }, data: { goalId: "g-1", goalOrder: 1 } }),
    );
  });
});
