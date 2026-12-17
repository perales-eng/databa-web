// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SERVER_DIR = join(process.cwd(), "src", "server");

// Escritura Prisma: db.<model>.(create|update|delete|upsert|*Many)(
const WRITE_RX = /\bdb\.\w+\.(create|update|delete|upsert|createMany|updateMany|deleteMany)\s*\(/;
const REDIRECT_RX = /\bredirect\s*\(/;
// Escape hatch por archivo (raro): comentario en el archivo.
const OPT_OUT = "sw-cache-safe: redirect intencional";

/** Quita comentarios de línea y de bloque. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

/** Itera el "cuerpo" de cada `export async function NAME(`, delimitado como el
 *  span desde su declaración hasta la siguiente (o el fin del archivo). Se evita
 *  a propósito el brace-matching: los tipos de retorno con objetos inline, p.ej.
 *  `): Promise<{ ok: true } | { ok: false }>`, tienen `{` que confundían a un
 *  matcher de llaves y hacían que el guardrail se saltara justo esas funciones.
 *  El span puede arrastrar helpers no exportados intermedios, pero para un
 *  guardrail eso solo agrega cobertura (nunca resta). Trabaja sobre la fuente
 *  sin comentarios para no falsar sobre `// Sin redirect()...`. */
function* functionBodies(raw: string): Generator<{ name: string; body: string }> {
  const noComments = stripComments(raw);
  const rx = /export\s+async\s+function\s+(\w+)\s*\(/g;
  const marks: { name: string; index: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = rx.exec(noComments))) {
    marks.push({ name: m[1], index: m.index });
  }
  for (let k = 0; k < marks.length; k++) {
    const start = marks[k].index;
    const end = k + 1 < marks.length ? marks[k + 1].index : noComments.length;
    yield { name: marks[k].name, body: noComments.slice(start, end) };
  }
}

describe("guardrail: ninguna server action mutante usa redirect()", () => {
  const files = readdirSync(SERVER_DIR).filter((f) => f.endsWith(".ts"));

  for (const file of files) {
    it(`${file}: sin redirect() tras escritura Prisma`, () => {
      const raw = readFileSync(join(SERVER_DIR, file), "utf8");
      const hasOptOut = raw.includes(OPT_OUT);
      const offenders: string[] = [];
      for (const { name, body } of functionBodies(raw)) {
        if (WRITE_RX.test(body) && REDIRECT_RX.test(body) && !hasOptOut) {
          offenders.push(name);
        }
      }
      expect(
        offenders,
        `redirect() tras escritura Prisma en ${file}: ${offenders.join(", ")}. ` +
          `Devolvé {ok, redirectTo} y navegá client-side (ver spec), o marcá el ` +
          `archivo con "// ${OPT_OUT}" si el redirect es realmente intencional.`,
      ).toEqual([]);
    });
  }
});
