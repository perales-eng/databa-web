import { describe, it, expect } from "vitest";
import { computeAimLine } from "@/lib/reports/aim-line";

const pts = (vals: number[], dates: string[]) =>
  vals.map((v, i) => ({ date: dates[i], value: v }));

describe("computeAimLine", () => {
  const dates = ["2026-05-01", "2026-05-02", "2026-05-03", "2026-05-04"];

  it("sin fases: traza desde el primer punto hasta la meta en la última fecha", () => {
    const data = pts([8, 6, 4, 3], dates);
    expect(computeAimLine(dates, data, [], 2)).toEqual({
      fromDate: "2026-05-01",
      fromValue: 8,
      toDate: "2026-05-04",
      toValue: 2,
    });
  });

  it("con fase y datos de línea base: arranca en el límite al promedio de la base", () => {
    // base = 05-01, 05-02 (media 9) ; intervención empieza en 05-03
    const data = pts([8, 10, 4, 3], dates);
    expect(computeAimLine(dates, data, ["2026-05-03"], 2)).toEqual({
      fromDate: "2026-05-03",
      fromValue: 9,
      toDate: "2026-05-04",
      toValue: 2,
    });
  });

  it("usa la fase más temprana cuando hay varias", () => {
    const data = pts([8, 10, 4, 3], dates);
    const r = computeAimLine(dates, data, ["2026-05-04", "2026-05-03"], 2);
    expect(r?.fromDate).toBe("2026-05-03");
    expect(r?.fromValue).toBe(9);
  });

  it("fase anterior a todos los datos (sin base previa): cae al primer punto", () => {
    const data = pts([8, 6, 4, 3], dates);
    const r = computeAimLine(dates, data, ["2026-05-01"], 2);
    expect(r).toEqual({
      fromDate: "2026-05-01",
      fromValue: 8,
      toDate: "2026-05-04",
      toValue: 2,
    });
  });

  it("promedio con decimales se redondea a 2", () => {
    const data = pts([8, 9, 4, 3], ["2026-05-01", "2026-05-02", "2026-05-03", "2026-05-04"]);
    // base 05-01..05-02 → (8+10)/... aquí (8+9)/2 = 8.5
    const r = computeAimLine(dates, data, ["2026-05-03"], 2);
    expect(r?.fromValue).toBe(8.5);
  });

  it("menos de 2 puntos → null", () => {
    expect(computeAimLine(["2026-05-01"], pts([5], ["2026-05-01"]), [], 2)).toBeNull();
    expect(computeAimLine([], [], [], 2)).toBeNull();
  });
});
