// @vitest-environment jsdom
//
// Guardarraíl contra la CLASE de bug "campo disabled/ausente no viaja en el
// FormData → la server action lo recibe null → falla en silencio" (el bug real
// de methodType en updateBehaviorMethod, dic 2026).
//
// En vez de inspeccionar el <form> estático, ENVIAMOS cada form y capturamos el
// FormData que efectivamente recibe la action (mockeada). Así validamos el
// contrato real, incluyendo los campos inyectados con formData.set() (studentId,
// color). Si alguien agrega un campo disabled/condicional que la action necesita,
// este test lo caza — jsdom respeta la exclusión de controles disabled igual que
// el browser.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}));

// mutate() pass-through: ejecuta la acción tal cual (el flujo real solo emite un
// evento tras el éxito). createStudentOffline/createSessionOffline no se usan en
// modo edición, pero el form los importa → los stubbeamos.
vi.mock("@/lib/offline-client", () => ({
  mutate: vi.fn(async (action: unknown) =>
    typeof action === "function" ? (action as () => Promise<unknown>)() : action,
  ),
  createStudentOffline: vi.fn(),
  createSessionOffline: vi.fn(),
}));

const { updateBehaviorMethod, updateStudent, updateSession } = vi.hoisted(() => ({
  updateBehaviorMethod: vi.fn(async () => ({ ok: true, id: "bm-1" })),
  updateStudent: vi.fn(async () => ({ ok: true, id: "s-1" })),
  updateSession: vi.fn(async () => ({ ok: true, id: "sess-1" })),
}));

vi.mock("@/server/behaviors", () => ({
  updateBehaviorMethod,
  createBehaviorMethod: vi.fn(async () => ({ ok: true, id: "bm-1" })),
}));
vi.mock("@/server/students", () => ({
  updateStudent,
  createStudent: vi.fn(async () => ({ ok: true, id: "s-1" })),
}));
vi.mock("@/server/sessions", () => ({
  updateSession,
  createSession: vi.fn(async () => ({ ok: true, id: "sess-1" })),
}));
vi.mock("@/server/objectives", () => ({
  createObjective: vi.fn(async () => ({ ok: true, id: "ob-1" })),
  updateObjective: vi.fn(async () => ({ ok: true })),
  deleteObjective: vi.fn(async () => ({ ok: true })),
  reorderObjectives: vi.fn(async () => ({ ok: true })),
}));

import { BehaviorMethodForm } from "@/components/behaviors/behavior-method-form";
import { StudentForm } from "@/app/(app)/students/student-form";
import { SessionForm } from "@/components/sessions/session-form";

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function submitAndGetFormData(
  container: HTMLElement,
  spy: ReturnType<typeof vi.fn>,
  formDataArgIndex: number,
): Promise<FormData> {
  const form = container.querySelector("form");
  if (!form) throw new Error("no se encontró <form>");
  fireEvent.submit(form);
  await waitFor(() => expect(spy).toHaveBeenCalled());
  return spy.mock.calls[0][formDataArgIndex] as FormData;
}

describe("contrato form → server action (anti campo-fantasma)", () => {
  it("BehaviorMethodForm (edición) envía los campos que lee la action; methodType NO viaja (select disabled → el server lo toma del DB)", async () => {
    const { container } = render(
      <BehaviorMethodForm
        studentId="student-1"
        catalog={[]}
        initial={{
          id: "bm-1",
          behaviorName: "Conducta X",
          methodType: "FREQUENCY",
          description: "una descripción",
          baseline: "8-10 incidentes / sesión",
          intensity: "Nivel 3 (>10 min)",
          procedure: "1. Preparar. 2. Reforzar.",
          isReduction: true,
          functionTypes: ["Escape"],
          config: { saveFrequency: true, saveTotalOccurrences: true, saveIRT: true },
        }}
      />,
    );
    // updateBehaviorMethod.bind(null, id, studentId) → se llama con (id, studentId, formData)
    const fd = await submitAndGetFormData(container, updateBehaviorMethod, 2);
    const keys = [...fd.keys()];

    // Campos que la action lee del form (no-checkbox): deben estar presentes.
    for (const k of ["behaviorName", "description", "baseline", "intensity", "procedure", "isReduction", "functionTypes"]) {
      expect(keys).toContain(k);
    }
    // El bug: methodType va disabled al editar → NO viaja. El fix hace que el
    // server lo lea del registro existente. Si esto cambiara, revisar el server.
    expect(keys).not.toContain("methodType");
  });

  it("StudentForm (edición) envía todos los campos de la action, incluido color inyectado por formData.set", async () => {
    const { container } = render(
      <StudentForm
        initial={{
          id: "s-1",
          name: "Juan",
          color: "#0F766E",
          birthDate: new Date("2020-01-01"),
          notes: "una nota",
        }}
      />,
    );
    // updateStudent(id, formData) → formData es el arg índice 1
    const fd = await submitAndGetFormData(container, updateStudent, 1);
    const keys = [...fd.keys()];
    for (const k of ["name", "color", "birthDate", "notes"]) {
      expect(keys).toContain(k);
    }
  });

  it("SessionForm (edición) envía todos los campos de la action, incluido studentId inyectado por formData.set", async () => {
    const { container } = render(
      <SessionForm
        studentId="stud-1"
        initial={{
          id: "sess-1",
          title: "Sesión",
          description: "detalle",
          sessionDate: new Date("2026-01-01T10:00:00"),
          durationMin: 60,
          sessionType: "SCHEDULED",
          status: "PENDING",
        }}
      />,
    );
    // updateSession(id, formData) → formData es el arg índice 1
    const fd = await submitAndGetFormData(container, updateSession, 1);
    const keys = [...fd.keys()];
    for (const k of ["studentId", "title", "description", "sessionDate", "durationMin", "sessionType", "status"]) {
      expect(keys).toContain(k);
    }
  });
});
