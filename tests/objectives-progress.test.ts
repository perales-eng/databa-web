import { describe, it, expect } from "vitest";
import { displayStatus } from "@/lib/reports/objectives";

describe("displayStatus", () => {
  it("no iniciado si el método no tiene mediciones", () => {
    expect(displayStatus({ masteredAt: null }, { hasData: false })).toBe("no_iniciado");
  });
  it("en progreso si hay datos y no está dominado", () => {
    expect(displayStatus({ masteredAt: null }, { hasData: true })).toBe("en_progreso");
  });
  it("logrado si masteredAt está seteado (aunque no haya datos registrados)", () => {
    expect(displayStatus({ masteredAt: "2026-05-01" }, { hasData: false })).toBe("logrado");
  });
});
