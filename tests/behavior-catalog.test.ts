import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const m = {
    behavior: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  };
  return { mockDb: m };
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/auth-helpers", () => ({
  requireOrganization: vi.fn(async () => ({
    user: { id: "user-1", email: "u@example.com", name: "U", memberships: [] },
    organization: { id: "org-1", name: "Org", slug: "org" },
    role: "OWNER",
  })),
}));

import { createBehavior } from "@/server/behavior-catalog";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createBehavior", () => {
  it("persiste la definición operacional (definición topográfica, ejemplos, no-ejemplos)", async () => {
    mockDb.behavior.findUnique.mockResolvedValueOnce(null);
    mockDb.behavior.create.mockResolvedValueOnce({ id: "b-1" });

    const fd = new FormData();
    fd.set("name", "Mouthing");
    fd.set("topographicalDefinition", "Insertar objetos no comestibles más allá del plano de los labios.");
    fd.set("examples", "Masticar lápices, chupar el cuello de la camiseta.");
    fd.set("nonExamples", "Lamer restos de comida de un utensilio.");

    const result = await createBehavior(fd);

    expect(result).toEqual({ ok: true, id: "b-1" });
    expect(mockDb.behavior.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Mouthing",
          topographicalDefinition: "Insertar objetos no comestibles más allá del plano de los labios.",
          examples: "Masticar lápices, chupar el cuello de la camiseta.",
          nonExamples: "Lamer restos de comida de un utensilio.",
        }),
      }),
    );
  });

  it("campos de definición ausentes se guardan como null", async () => {
    mockDb.behavior.findUnique.mockResolvedValueOnce(null);
    mockDb.behavior.create.mockResolvedValueOnce({ id: "b-2" });

    const fd = new FormData();
    fd.set("name", "Conducta sin definición");

    await createBehavior(fd);

    expect(mockDb.behavior.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          topographicalDefinition: null,
          examples: null,
          nonExamples: null,
        }),
      }),
    );
  });
});
