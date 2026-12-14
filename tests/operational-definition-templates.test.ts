import { describe, it, expect } from "vitest";
import {
  OPERATIONAL_DEFINITION_TEMPLATES,
  findOperationalDefinitionTemplate,
} from "@/lib/behaviors/operational-definition-templates";

describe("operational definition templates", () => {
  it("expone una biblioteca no vacía", () => {
    expect(OPERATIONAL_DEFINITION_TEMPLATES.length).toBeGreaterThan(5);
  });

  it("todas las plantillas tienen id único y campos requeridos no vacíos", () => {
    const ids = new Set<string>();
    for (const t of OPERATIONAL_DEFINITION_TEMPLATES) {
      expect(t.id, `id de "${t.name}"`).toMatch(/\S/);
      expect(ids.has(t.id), `id duplicado: ${t.id}`).toBe(false);
      ids.add(t.id);
      expect(t.name).toMatch(/\S/);
      expect(t.topographicalDefinition).toMatch(/\S/);
      expect(t.examples).toMatch(/\S/);
      expect(t.nonExamples).toMatch(/\S/);
    }
  });

  it("findOperationalDefinitionTemplate devuelve la plantilla por id", () => {
    const t = findOperationalDefinitionTemplate("mouthing");
    expect(t).toBeDefined();
    expect(t?.name.toLowerCase()).toContain("boca");
  });

  it("findOperationalDefinitionTemplate devuelve undefined si no existe", () => {
    expect(findOperationalDefinitionTemplate("no-existe")).toBeUndefined();
  });
});
