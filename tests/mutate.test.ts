// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

// Evitar que offline-client cargue los handlers reales (tocan next-auth/server).
vi.mock("@/lib/offline-handlers", () => ({ handlers: {} }));

import { mutate, QUEUE_SYNCED_EVENT } from "@/lib/offline-client";

function emitted(spy: ReturnType<typeof vi.spyOn>): boolean {
  return spy.mock.calls.some(
    ([e]: [Event]) => e instanceof CustomEvent && e.type === QUEUE_SYNCED_EVENT,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe("mutate", () => {
  it("purga (emite QUEUE_SYNCED_EVENT) aunque la action lance, y re-lanza el error", async () => {
    const spy = vi.spyOn(window, "dispatchEvent");
    await expect(mutate(() => Promise.reject(new Error("NEXT_REDIRECT")))).rejects.toThrow("NEXT_REDIRECT");
    expect(emitted(spy)).toBe(true);
  });

  it("emite el evento cuando la action devuelve {ok:true}", async () => {
    const spy = vi.spyOn(window, "dispatchEvent");
    await mutate(() => Promise.resolve({ ok: true }));
    expect(emitted(spy)).toBe(true);
  });

  it("emite el evento cuando la action devuelve void (no es un {ok:false})", async () => {
    const spy = vi.spyOn(window, "dispatchEvent");
    await mutate(() => Promise.resolve(undefined));
    expect(emitted(spy)).toBe(true);
  });

  it("NO emite el evento cuando la action devuelve {ok:false}", async () => {
    const spy = vi.spyOn(window, "dispatchEvent");
    const result = await mutate(() => Promise.resolve({ ok: false, error: "x" }));
    expect(result).toEqual({ ok: false, error: "x" });
    expect(emitted(spy)).toBe(false);
  });
});
