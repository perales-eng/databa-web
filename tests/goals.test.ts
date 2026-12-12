import { describe, it, expect } from "vitest";
import { deriveStudentObjectiveStates, goalProgress } from "@/lib/reports/objectives";

type O = {
  id: string; behaviorMethodId: string; goalId: string | null;
  order: number; goalOrder: number; masteredAt: string | null;
};
const o = (id: string, p: Partial<O>): O => ({
  id, behaviorMethodId: "m1", goalId: null, order: 0, goalOrder: 0, masteredAt: null, ...p,
});

describe("deriveStudentObjectiveStates", () => {
  it("STOs sueltos: se derivan por método (como A)", () => {
    const objs = [o("a", { behaviorMethodId: "m1", order: 0 }), o("b", { behaviorMethodId: "m1", order: 1 })];
    const r = deriveStudentObjectiveStates(objs, { m1: "sequential" }, {});
    expect(r.find((x) => x.id === "a")!.state).toBe("active");
    expect(r.find((x) => x.id === "b")!.state).toBe("pending");
  });

  it("STOs de un LTG secuencial: el modo del LTG manda, ordena por goalOrder cruzando métodos", () => {
    const objs = [
      o("a", { behaviorMethodId: "m1", goalId: "g1", goalOrder: 0 }),
      o("b", { behaviorMethodId: "m2", goalId: "g1", goalOrder: 1 }),
    ];
    const r = deriveStudentObjectiveStates(objs, { m1: "parallel", m2: "parallel" }, { g1: "sequential" });
    expect(r.find((x) => x.id === "a")!.state).toBe("active");
    expect(r.find((x) => x.id === "b")!.state).toBe("pending");
  });

  it("LTG secuencial con el primero dominado → se activa el siguiente", () => {
    const objs = [
      o("a", { goalId: "g1", goalOrder: 0, masteredAt: "2026-05-01" }),
      o("b", { goalId: "g1", goalOrder: 1 }),
    ];
    const r = deriveStudentObjectiveStates(objs, {}, { g1: "sequential" });
    expect(r.find((x) => x.id === "a")!.state).toBe("mastered");
    expect(r.find((x) => x.id === "b")!.state).toBe("active");
  });

  it("mixto: en un mismo método, los sueltos van por el método y los de un LTG por el LTG", () => {
    const objs = [
      o("loose", { behaviorMethodId: "m1", order: 0 }),
      o("goal", { behaviorMethodId: "m1", goalId: "g1", goalOrder: 0 }),
    ];
    const r = deriveStudentObjectiveStates(objs, { m1: "sequential" }, { g1: "parallel" });
    expect(r.find((x) => x.id === "loose")!.state).toBe("active");
    expect(r.find((x) => x.id === "goal")!.state).toBe("active");
  });

  it("preserva el `order` original de cada objetivo (no lo pisa con goalOrder)", () => {
    const objs = [o("a", { goalId: "g1", order: 7, goalOrder: 0 })];
    const r = deriveStudentObjectiveStates(objs, {}, { g1: "parallel" });
    expect(r[0].order).toBe(7);
  });
});

describe("goalProgress", () => {
  it("cuenta dominados y sugiere cuando están todos y el goal no está dominado", () => {
    const objs = [{ masteredAt: "2026-05-01" }, { masteredAt: null }];
    expect(goalProgress(objs, null)).toEqual({ total: 2, mastered: 1, allMastered: false, suggestMastered: false });
  });
  it("todos dominados y goal sin masteredAt → suggestMastered true", () => {
    expect(goalProgress([{ masteredAt: "x" }, { masteredAt: "y" }], null)).toEqual({ total: 2, mastered: 2, allMastered: true, suggestMastered: true });
  });
  it("todos dominados pero el goal ya está dominado → no sugiere", () => {
    expect(goalProgress([{ masteredAt: "x" }], "2026-05-02").suggestMastered).toBe(false);
  });
  it("sin STOs → 0/0, no sugiere", () => {
    expect(goalProgress([], null)).toEqual({ total: 0, mastered: 0, allMastered: false, suggestMastered: false });
  });
});
