import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// DIAGNÓSTICO TEMPORAL de performance de DB. Mide dónde se va el tiempo por
// request en serverless: setup de conexión vs ejecución de query vs red.
// Gate simple por query param (?key=perfcheck). Borrar cuando terminemos.
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("key") !== "perfcheck") {
    return NextResponse.json({ error: "nope" }, { status: 403 });
  }

  const t: Record<string, number> = {};
  const mark = async (name: string, fn: () => Promise<unknown>) => {
    const s = Date.now();
    await fn();
    t[name] = Date.now() - s;
  };

  // 1ra query cruda: paga el setup de conexión (TCP/TLS/pooler) + round-trip.
  await mark("select1_cold", () => db.$queryRaw`SELECT 1`);
  // 2da query cruda: conexión ya caliente → solo round-trip + ejecución.
  await mark("select1_warm", () => db.$queryRaw`SELECT 1`);
  // 3ra: otra cruda para ver consistencia.
  await mark("select1_warm2", () => db.$queryRaw`SELECT 1`);
  // Query real típica de página.
  await mark("user_count", () => db.user.count());
  await mark("student_count", () => db.student.count());

  return NextResponse.json(
    { timings_ms: t, region: process.env.VERCEL_REGION ?? "?" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
