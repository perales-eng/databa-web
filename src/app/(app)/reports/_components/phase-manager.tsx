"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createPhase, deletePhase } from "@/server/phases";

type Phase = { id: string; name: string; date: string };

const SUGGESTIONS = ["Línea base", "Intervención", "Reversión", "Seguimiento"];

export function PhaseManager({
  behaviorMethodId,
  phases,
}: {
  behaviorMethodId: string;
  phases: Phase[];
}) {
  const router = useRouter();
  const listId = `phase-suggestions-${behaviorMethodId}`;
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [date, setDate] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function add() {
    setPending(true);
    setError(null);
    const res = await createPhase({ behaviorMethodId, name, startDate: date });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setName("");
    setDate("");
    setOpen(false);
    router.refresh();
  }

  async function remove(id: string) {
    await deletePhase(id);
    router.refresh();
  }

  return (
    <div className="mt-2 border-t pt-2">
      <div className="flex flex-wrap items-center gap-2">
        {phases.map((p) => (
          <span
            key={p.id}
            className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground"
          >
            {p.name} · {p.date}
            <button
              type="button"
              onClick={() => remove(p.id)}
              className="text-muted-foreground hover:text-destructive"
              aria-label={`Borrar fase ${p.name}`}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </span>
        ))}
        {!open && (
          <Button variant="outline" size="sm" className="h-7" onClick={() => setOpen(true)}>
            <Plus className="h-3 w-3" /> Línea de fase
          </Button>
        )}
      </div>

      {open && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <Input
            list={listId}
            placeholder="Fase (ej. Intervención)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-8 w-48"
          />
          <datalist id={listId}>
            {SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-8 w-40"
          />
          <Button size="sm" className="h-8" onClick={add} disabled={pending || !name || !date}>
            {pending ? "Guardando…" : "Agregar"}
          </Button>
          <Button variant="ghost" size="sm" className="h-8" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          {error && <p className="w-full text-xs text-destructive">{error}</p>}
        </div>
      )}
    </div>
  );
}
