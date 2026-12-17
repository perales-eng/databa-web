"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteBehaviorMethod } from "@/server/behaviors";
import { mutate } from "@/lib/offline-client";

export function DeleteBehaviorMethodButton({
  id,
  studentId,
  behaviorName,
}: {
  id: string;
  studentId: string;
  behaviorName: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);

  async function handleDelete() {
    if (!confirm(`¿Eliminar el objetivo a largo plazo "${behaviorName}"? Esta acción no se puede deshacer.`)) return;
    setLoading(true);
    const result = await mutate(() => deleteBehaviorMethod(id, studentId));
    if (!result.ok) {
      toast.error(result.error ?? "Error al eliminar el objetivo a largo plazo");
      setLoading(false);
      return;
    }
    toast.success("Objetivo a largo plazo eliminado");
    router.refresh();
  }

  return (
    <Button variant="ghost" size="icon" onClick={handleDelete} disabled={loading} className="h-8 w-8 text-muted-foreground hover:text-destructive">
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}
