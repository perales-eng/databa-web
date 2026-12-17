import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const m = {
    behaviorMethod: { findFirst: vi.fn(), update: vi.fn() },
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
vi.mock("@/server/behavior-catalog", () => ({
  upsertBehaviorByName: vi.fn(async () => ({ id: "behavior-1", name: "Conducta X" })),
}));

import { updateBehaviorMethod, deleteBehaviorMethod } from "@/server/behaviors";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("updateBehaviorMethod", () => {
  it("guarda aunque el FormData NO traiga methodType (el <select> va disabled al editar)", async () => {
    // El select de methodType se renderiza `disabled` al editar, así que el
    // navegador NO envía ese campo. La action debe usar el tipo del registro
    // existente en vez de fallar la validación del enum.
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({
      id: "bm-1",
      organizationId: "org-1",
      methodType: "FREQUENCY",
      deletedAt: null,
    });
    mockDb.behaviorMethod.update.mockResolvedValueOnce({ id: "bm-1" });

    const fd = new FormData();
    fd.set("behaviorName", "Conducta X");
    // intencionalmente SIN methodType (el <select> disabled no se envía)
    fd.set("description", "");
    fd.set("functionTypes", "");
    fd.set("saveFrequency", "true");
    fd.set("saveTotalOccurrences", "true");
    fd.set("saveIRT", "false");

    const result = await updateBehaviorMethod("bm-1", "student-1", fd);

    expect(result).toEqual({ ok: true, id: "bm-1" });
    expect(mockDb.behaviorMethod.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "bm-1" },
        data: expect.objectContaining({ methodType: "FREQUENCY", behaviorName: "Conducta X" }),
      }),
    );
  });

  it("persiste baseline e intensity (valores clínicos por programa)", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({
      id: "bm-1",
      organizationId: "org-1",
      methodType: "FREQUENCY",
      deletedAt: null,
    });
    mockDb.behaviorMethod.update.mockResolvedValueOnce({ id: "bm-1" });

    const fd = new FormData();
    fd.set("behaviorName", "Conducta X");
    fd.set("saveFrequency", "true");
    fd.set("saveTotalOccurrences", "true");
    fd.set("saveIRT", "false");
    fd.set("baseline", "8-10 incidentes / sesión");
    fd.set("intensity", "Nivel 3 (>10 min)");

    const result = await updateBehaviorMethod("bm-1", "student-1", fd);

    expect(result).toEqual({ ok: true, id: "bm-1" });
    expect(mockDb.behaviorMethod.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          baseline: "8-10 incidentes / sesión",
          intensity: "Nivel 3 (>10 min)",
        }),
      }),
    );
  });

  it("baseline/intensity ausentes se guardan como null", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({
      id: "bm-1",
      organizationId: "org-1",
      methodType: "FREQUENCY",
      deletedAt: null,
    });
    mockDb.behaviorMethod.update.mockResolvedValueOnce({ id: "bm-1" });

    const fd = new FormData();
    fd.set("behaviorName", "Conducta X");
    fd.set("saveFrequency", "true");
    fd.set("saveTotalOccurrences", "true");
    fd.set("saveIRT", "false");

    await updateBehaviorMethod("bm-1", "student-1", fd);

    expect(mockDb.behaviorMethod.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ baseline: null, intensity: null }),
      }),
    );
  });

  it("persiste procedure e isReduction, y guarda functionTypes solo si es a disminuir", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({
      id: "bm-1", organizationId: "org-1", methodType: "FREQUENCY", deletedAt: null,
    });
    mockDb.behaviorMethod.update.mockResolvedValueOnce({ id: "bm-1" });

    const fd = new FormData();
    fd.set("behaviorName", "Reducir mouthing");
    fd.set("saveFrequency", "true");
    fd.set("saveTotalOccurrences", "true");
    fd.set("saveIRT", "false");
    fd.set("procedure", "1. Mordedor disponible. 2. Reforzar manos ocupadas.");
    fd.set("isReduction", "true");
    fd.set("functionTypes", "Sensorial, Automático");

    await updateBehaviorMethod("bm-1", "student-1", fd);

    expect(mockDb.behaviorMethod.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          procedure: "1. Mordedor disponible. 2. Reforzar manos ocupadas.",
          isReduction: true,
          functionTypes: ["Sensorial", "Automático"],
        }),
      }),
    );
  });

  it("ignora functionTypes si NO es una conducta a disminuir", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({
      id: "bm-1", organizationId: "org-1", methodType: "FREQUENCY", deletedAt: null,
    });
    mockDb.behaviorMethod.update.mockResolvedValueOnce({ id: "bm-1" });

    const fd = new FormData();
    fd.set("behaviorName", "Pedir ayuda");
    fd.set("saveFrequency", "true");
    fd.set("saveTotalOccurrences", "true");
    fd.set("saveIRT", "false");
    fd.set("isReduction", "false");
    fd.set("functionTypes", "Escape"); // debe ignorarse

    await updateBehaviorMethod("bm-1", "student-1", fd);

    expect(mockDb.behaviorMethod.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ isReduction: false, functionTypes: [] }),
      }),
    );
  });

  it("rechaza si el método no existe o no es de la organización", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce(null);
    const fd = new FormData();
    fd.set("behaviorName", "Conducta X");
    const result = await updateBehaviorMethod("bm-x", "student-1", fd);
    expect(result).toEqual({ ok: false, error: "Objetivo a largo plazo no encontrado" });
    expect(mockDb.behaviorMethod.update).not.toHaveBeenCalled();
  });
});

describe("deleteBehaviorMethod", () => {
  it("soft-borra (setea deletedAt) y devuelve {ok:true} sin lanzar (no usa redirect)", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce({ id: "bm-1", organizationId: "org-1", deletedAt: null });
    mockDb.behaviorMethod.update.mockResolvedValueOnce({ id: "bm-1" });

    const res = await deleteBehaviorMethod("bm-1", "student-1");

    expect(res).toEqual({ ok: true });
    expect(mockDb.behaviorMethod.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "bm-1" },
        data: expect.objectContaining({ deletedAt: expect.any(Date) }),
      }),
    );
  });

  it("si no existe, devuelve {ok:true} (idempotente) sin update", async () => {
    mockDb.behaviorMethod.findFirst.mockResolvedValueOnce(null);
    const res = await deleteBehaviorMethod("x", "student-1");
    expect(res).toEqual({ ok: true });
    expect(mockDb.behaviorMethod.update).not.toHaveBeenCalled();
  });
});
