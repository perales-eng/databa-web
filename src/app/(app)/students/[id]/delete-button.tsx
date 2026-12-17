"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteStudent } from "@/server/students";
import { mutate } from "@/lib/offline-client";

export function DeleteStudentButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  function onClick() {
    if (!confirm(`¿Eliminar al estudiante "${name}"? Esta acción puede deshacerse desde la base de datos.`)) {
      return;
    }
    startTransition(async () => {
      const result = await mutate(() => deleteStudent(id));
      if (!result.ok) {
        toast.error(result.error ?? "No se pudo eliminar al estudiante");
        return;
      }
      // mutate() ya emitió el evento → SyncRefresh purgó el HTML_CACHE del SW,
      // así que el destino se pide fresco (sin el estudiante borrado).
      router.push(result.redirectTo);
    });
  }

  return (
    <Button variant="outline" onClick={onClick} disabled={pending}>
      <Trash2 className="h-4 w-4" /> {pending ? "Eliminando…" : "Eliminar"}
    </Button>
  );
}
