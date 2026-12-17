"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteSession } from "@/server/sessions";
import { mutate } from "@/lib/offline-client";

export function DeleteSessionButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  function onClick() {
    if (!confirm(`¿Eliminar la sesión "${title}"?`)) return;
    startTransition(async () => {
      const result = await mutate(() => deleteSession(id));
      if (!result.ok) {
        toast.error(result.error ?? "No se pudo eliminar la sesión");
        return;
      }
      router.push(result.redirectTo);
    });
  }

  return (
    <Button variant="outline" onClick={onClick} disabled={pending}>
      <Trash2 className="h-4 w-4" /> {pending ? "Eliminando…" : "Eliminar"}
    </Button>
  );
}
