import { NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { db } from "@/lib/db";

// DIAGNÓSTICO TEMPORAL de performance de DB. Mide latencia por query y compara
// endpoint pooled vs direct + muestra la región de cada host. Borrar al terminar.
function hostRegion(url: string | undefined): string {
  if (!url) return "(unset)";
  try {
    const h = new URL(url).host;
    const m = h.match(/\.([a-z]{2}-[a-z]+-\d)\./);
    return `${m ? m[1] : "?"} | ${h.replace(/^[^.]+/, "ep-***")}`;
  } catch {
    return "(parse-fail)";
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("key") !== "perfcheck") {
    return NextResponse.json({ error: "nope" }, { status: 403 });
  }

  const t: Record<string, number> = {};
  const mark = async (name: string, fn: () => Promise<unknown>) => {
    const s = Date.now();
    try {
      await fn();
    } catch {
      t[name + "_ERR"] = 1;
    }
    t[name] = Date.now() - s;
  };

  // Pooled (DATABASE_URL, lo que usa la app).
  await mark("pooled_select1_a", () => db.$queryRaw`SELECT 1`);
  await mark("pooled_select1_b", () => db.$queryRaw`SELECT 1`);

  // Direct (DIRECT_URL) con un cliente aparte, para ver si el pooler es el costo.
  const direct = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
  await mark("direct_select1_a", () => direct.$queryRaw`SELECT 1`);
  await mark("direct_select1_b", () => direct.$queryRaw`SELECT 1`);
  await direct.$disconnect().catch(() => {});

  return NextResponse.json(
    {
      timings_ms: t,
      vercel_region: process.env.VERCEL_REGION ?? "?",
      pooled_host: hostRegion(process.env.DATABASE_URL),
      direct_host: hostRegion(process.env.DIRECT_URL),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
