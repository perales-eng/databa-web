import { describe, it, expect } from "vitest";
import { evaluateMastery } from "@/lib/reports/objectives";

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
