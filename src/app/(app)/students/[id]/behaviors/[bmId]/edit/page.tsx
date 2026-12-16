import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireOrganization } from "@/lib/auth-helpers";
import { db } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BehaviorMethodForm } from "@/components/behaviors/behavior-method-form";
import { listObjectivesForMethods } from "@/server/queries-reports";
import { ObjectiveManager } from "@/app/(app)/reports/_components/objective-manager";

export default async function EditBehaviorMethodPage({
  params,
}: {
  params: Promise<{ id: string; bmId: string }>;
}) {
  const { organization } = await requireOrganization();
  const { id, bmId } = await params;

  const student = await db.student.findFirst({
    where: { id, organizationId: organization.id, deletedAt: null },
  });
  if (!student) notFound();

  const bm = await db.behaviorMethod.findFirst({
    where: { id: bmId, studentId: id, organizationId: organization.id, deletedAt: null },
  });
  if (!bm) notFound();

  const objData = (await listObjectivesForMethods(organization.id, [bm.id]))[bm.id] ?? { mode: "parallel" as const, objectives: [] };

  // ¿El programa ya tiene mediciones? (para el estado "en progreso" de los objetivos)
  const [mr, orr, tsr] = await Promise.all([
    db.measurementResult.count({ where: { behaviorMethodId: bm.id } }),
    db.opportunityResult.count({ where: { behaviorMethodId: bm.id } }),
    db.temporalSamplingResult.count({ where: { behaviorMethodId: bm.id } }),
  ]);
  const hasData = mr + orr + tsr > 0;

  const catalog = await db.behavior.findMany({
    where: { organizationId: organization.id, deletedAt: null },
    orderBy: { name: "asc" },
    select: { name: true },
  });

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href={`/students/${student.id}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" /> Volver al perfil
      </Link>
      <Card>
        <CardHeader>
          <CardTitle>Editar objetivo a largo plazo</CardTitle>
          <CardDescription>{student.name}</CardDescription>
        </CardHeader>
        <CardContent>
          <BehaviorMethodForm
            studentId={student.id}
            catalog={catalog.map((c) => c.name)}
            initial={{
              id: bm.id,
              behaviorName: bm.behaviorName,
              methodType: bm.methodType,
              description: bm.description,
              baseline: bm.baseline,
              intensity: bm.intensity,
              procedure: bm.procedure,
              isReduction: bm.isReduction,
              functionTypes: bm.functionTypes,
              config: bm.config,
            }}
          />
        </CardContent>
      </Card>
      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">Objetivos</CardTitle>
          <CardDescription>Metas de corto plazo con criterio de dominio.</CardDescription>
        </CardHeader>
        <CardContent>
          <ObjectiveManager behaviorMethodId={bm.id} objectives={objData.objectives} mode={objData.mode} methodType={bm.methodType} hasData={hasData} />
        </CardContent>
      </Card>
    </div>
  );
}
