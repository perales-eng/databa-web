import { describe, it, expect } from "vitest";
import { phaseAnchorDate } from "@/lib/reports/phases";

describe("phaseAnchorDate", () => {
  const dates = ["2026-05-01", "2026-05-03", "2026-05-05"];

  it("ancla a la primera fecha >= startDate (dentro del rango)", () => {
    expect(phaseAnchorDate(dates, "2026-05-02")).toBe("2026-05-03");
    expect(phaseAnchorDate(dates, "2026-05-03")).toBe("2026-05-03");
  });

  it("si startDate es anterior a todo, ancla a la primera fecha", () => {
    expect(phaseAnchorDate(dates, "2026-04-20")).toBe("2026-05-01");
  });

  it("si startDate es posterior a todo, devuelve null", () => {
    expect(phaseAnchorDate(dates, "2026-05-06")).toBeNull();
  });

  it("dataset vacío devuelve null", () => {
    expect(phaseAnchorDate([], "2026-05-02")).toBeNull();
  });
});
