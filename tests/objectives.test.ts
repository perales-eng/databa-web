import { describe, it, expect } from "vitest";
import { evaluateMastery } from "@/lib/reports/objectives";
import { deriveObjectiveStates } from "@/lib/reports/objectives";

const pts = (vals: number[]) => vals.map((v, i) => ({ date: `2026-05-0${i + 1}`, value: v }));

describe("evaluateMastery", () => {
  it("GTE: racha final que alcanza N → met con metAtDate del último punto", () => {
    const r = evaluateMastery(pts([50, 80, 85, 90]), "GTE", 80, 3);
    expect(r).toEqual({ met: true, streak: 3, metAtDate: "2026-05-04" });
  });
  it("GTE: racha final insuficiente → no met", () => {
    const r = evaluateMastery(pts([80, 85, 70]), "GTE", 80, 3);
    expect(r.met).toBe(false);
    expect(r.streak).toBe(0);
    expect(r.metAtDate).toBeNull();
  });
  it("LTE: reducción por debajo del umbral", () => {
    const r = evaluateMastery(pts([5, 2, 1, 0]), "LTE", 2, 3);
    expect(r.met).toBe(true);
    expect(r.streak).toBe(3);
  });
  it("menos puntos que N → no met", () => {
    expect(evaluateMastery(pts([90, 90]), "GTE", 80, 3)).toEqual({ met: false, streak: 2, metAtDate: null });
  });
  it("vacío → no met", () => {
    expect(evaluateMastery([], "GTE", 80, 3)).toEqual({ met: false, streak: 0, metAtDate: null });
  });
});

const obj = (id: string, order: number, masteredAt: string | null) => ({ id, order, masteredAt });

describe("deriveObjectiveStates", () => {
  it("paralelo: no-dominados activos, dominados mastered", () => {
    const r = deriveObjectiveStates([obj("a", 0, null), obj("b", 1, "2026-05-01")], "parallel");
    expect(r.map((o) => o.state)).toEqual(["active", "mastered"]);
  });
  it("secuencial: solo el primer no-dominado activo, resto pendiente", () => {
    const r = deriveObjectiveStates([obj("a", 0, null), obj("b", 1, null), obj("c", 2, null)], "sequential");
    expect(r.map((o) => o.state)).toEqual(["active", "pending", "pending"]);
  });
  it("secuencial: salta los dominados y activa el siguiente no-dominado", () => {
    const r = deriveObjectiveStates([obj("a", 0, "2026-05-01"), obj("b", 1, null), obj("c", 2, null)], "sequential");
    expect(r.map((o) => o.state)).toEqual(["mastered", "active", "pending"]);
  });
  it("ordena por `order` antes de derivar", () => {
    const r = deriveObjectiveStates([obj("b", 1, null), obj("a", 0, null)], "sequential");
    expect(r.map((o) => o.id)).toEqual(["a", "b"]);
    expect(r.map((o) => o.state)).toEqual(["active", "pending"]);
  });
});
