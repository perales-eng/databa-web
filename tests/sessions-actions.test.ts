import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: { therapySession: { findFirst: vi.fn(), update: vi.fn() } },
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

import { deleteSession } from "@/server/sessions";

beforeEach(() => vi.clearAllMocks());

describe("deleteSession", () => {
  it("soft-deletea y devuelve {ok, redirectTo} al perfil del estudiante", async () => {
    mockDb.therapySession.findFirst.mockResolvedValueOnce({
      id: "ses-1", organizationId: "org-1", studentId: "stu-9", deletedAt: null,
    });
    mockDb.therapySession.update.mockResolvedValueOnce({ id: "ses-1" });

    const result = await deleteSession("ses-1");

    expect(result).toEqual({ ok: true, redirectTo: "/students/stu-9" });
    expect(mockDb.therapySession.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "ses-1" }, data: expect.objectContaining({ deletedAt: expect.any(Date) }) }),
    );
  });

  it("es idempotente: si la sesión no existe devuelve {ok:true}", async () => {
    mockDb.therapySession.findFirst.mockResolvedValueOnce(null);
    const result = await deleteSession("ses-404");
    expect(result).toEqual({ ok: true, redirectTo: "/students" });
    expect(mockDb.therapySession.update).not.toHaveBeenCalled();
  });
});
