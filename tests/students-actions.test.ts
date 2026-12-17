import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: { student: { findFirst: vi.fn(), update: vi.fn() } },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth-helpers", () => ({
  requireOrganization: vi.fn(async () => ({
    user: { id: "user-1", email: "u@example.com", name: "U", memberships: [] },
    organization: { id: "org-1", name: "Org", slug: "org" },
    role: "OWNER",
  })),
}));

import { deleteStudent } from "@/server/students";

beforeEach(() => vi.clearAllMocks());

describe("deleteStudent", () => {
  it("soft-deletea y devuelve {ok, redirectTo} sin lanzar", async () => {
    mockDb.student.findFirst.mockResolvedValueOnce({ id: "s-1", organizationId: "org-1", deletedAt: null });
    mockDb.student.update.mockResolvedValueOnce({ id: "s-1" });

    const result = await deleteStudent("s-1");

    expect(result).toEqual({ ok: true, redirectTo: "/students" });
    expect(mockDb.student.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "s-1" }, data: expect.objectContaining({ deletedAt: expect.any(Date) }) }),
    );
  });

  it("es idempotente: si el estudiante no existe devuelve {ok:true}", async () => {
    mockDb.student.findFirst.mockResolvedValueOnce(null);
    const result = await deleteStudent("s-404");
    expect(result).toEqual({ ok: true, redirectTo: "/students" });
    expect(mockDb.student.update).not.toHaveBeenCalled();
  });
});
