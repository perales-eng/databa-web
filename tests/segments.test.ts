import { describe, it, expect } from "vitest";
import { segmentSeries } from "@/lib/reports/segments";

const pts = (vals: number[], dates: string[]) => vals.map((v, i) => ({ date: dates[i], value: v }));
const DATES = ["2026-05-01", "2026-05-02", "2026-05-03", "2026-05-04"];

describe("segmentSeries", () => {
  it("sin límites: una sola serie con todos los valores", () => {
    const r = segmentSeries(pts([1, 2, 3, 4], DATES), []);
    expect(r.keys).toEqual(["seg0"]);
    expect(r.data.map((d) => d.seg0)).toEqual([1, 2, 3, 4]);
  });

  it("un límite parte la serie en dos (no se conectan entre fases)", () => {
    // límite en 05-02 → puntos con fecha > 05-02 pasan a la fase siguiente
    const r = segmentSeries(pts([1, 2, 3, 4], DATES), ["2026-05-02"]);
    expect(r.keys).toEqual(["seg0", "seg1"]);
    // 05-01 y 05-02 en seg0; 05-03 y 05-04 en seg1
    expect(r.data.map((d) => d.seg0)).toEqual([1, 2, null, null]);
    expect(r.data.map((d) => d.seg1)).toEqual([null, null, 3, 4]);
  });

  it("varios límites → varias fases", () => {
    const r = segmentSeries(pts([1, 2, 3, 4], DATES), ["2026-05-01", "2026-05-03"]);
    expect(r.keys).toEqual(["seg0", "seg1", "seg2"]);
    // 05-01 → seg0 ; 05-02,05-03 → seg1 ; 05-04 → seg2
    expect(r.data.map((d) => d.seg0)).toEqual([1, null, null, null]);
    expect(r.data.map((d) => d.seg1)).toEqual([null, 2, 3, null]);
    expect(r.data.map((d) => d.seg2)).toEqual([null, null, null, 4]);
  });

  it("preserva date y value originales", () => {
    const r = segmentSeries(pts([1, 2], ["2026-05-01", "2026-05-02"]), ["2026-05-01"]);
    expect(r.data[0]).toMatchObject({ date: "2026-05-01", value: 1 });
    expect(r.data[1]).toMatchObject({ date: "2026-05-02", value: 2 });
  });
});
