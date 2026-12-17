"use client";

import * as React from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mutate } from "@/lib/offline-client";
import { displayStatus } from "@/lib/reports/objectives";
import {
  createObjective, updateObjective, deleteObjective, reorderObjectives,
} from "@/server/objectives";

type Obj = {
  id: string; name: string; description: string | null;
  direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number;
  order: number; masteredAt: string | null;
};

/** Objetivo en borrador (al crear un programa todavía no existe en la BD). */
export type DraftObjective = {
  name: string; description: string; direction: "GTE" | "LTE";
  targetValue: number; consecutiveSessions: number;
};

type FormState = {
  id: string | null; name: string; description: string; direction: "GTE" | "LTE";
  targetValue: string; consecutiveSessions: string;
};
const empty: Omit<FormState, "id"> = {
  name: "", description: "", direction: "GTE", targetValue: "", consecutiveSessions: "3",
};

// Unidad del criterio según el tipo de medición.
const UNIT: Record<string, string> = {
  FREQUENCY: "/sesión", DURATION: "s", LATENCY: "s", INTENSITY: "(1-5)",
  PERCENTAGE_OPPORTUNITY: "%", TEMPORAL_SAMPLING: "%", EVENT_SAMPLING: "",
};
const STATUS_LABEL = { no_iniciado: "No iniciado", en_progreso: "En progreso", logrado: "Logrado" } as const;
const STATUS_CLASS = {
  no_iniciado: "bg-muted text-muted-foreground",
  en_progreso: "bg-amber-100 text-amber-700",
  logrado: "bg-emerald-100 text-emerald-700",
} as const;

type Props = {
  methodType: string;
  // Modo "en vivo" (edición de un programa existente):
  behaviorMethodId?: string;
  objectives?: Obj[];
  hasData?: boolean;
  // Modo "borrador" (creación): los objetivos se mantienen en memoria.
  draft?: boolean;
  draftValue?: DraftObjective[];
  onDraftChange?: (v: DraftObjective[]) => void;
};

export function ObjectiveManager(props: Props) {
  const { methodType } = props;
  const isDraft = !!props.draft;
  const unit = UNIT[methodType] ?? "";
  const draftValue = props.draftValue ?? [];
  const [form, setForm] = React.useState<FormState>({ id: null, ...empty });
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function save() {
    const payload = {
      name: form.name,
      description: form.description,
      direction: form.direction,
      targetValue: Number(form.targetValue),
      consecutiveSessions: Number(form.consecutiveSessions),
    };
    if (isDraft) {
      const next = [...draftValue];
      if (form.id !== null) next[Number(form.id)] = payload; else next.push(payload);
      props.onDraftChange?.(next);
      setForm({ id: null, ...empty });
      return;
    }
    setPending(true); setError(null);
    const res = form.id
      ? await mutate(() => updateObjective(form.id as string, payload))
      : await mutate(() => createObjective({ behaviorMethodId: props.behaviorMethodId as string, ...payload }));
    setPending(false);
    if (!res.ok) { setError(res.error); return; }
    setForm({ id: null, ...empty });
  }

  function removeDraft(i: number) { props.onDraftChange?.(draftValue.filter((_, idx) => idx !== i)); }
  async function removeLive(id: string) { await mutate(() => deleteObjective(id)); }

  function moveDraft(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= draftValue.length) return;
    const next = [...draftValue];
    [next[i], next[j]] = [next[j], next[i]];
    props.onDraftChange?.(next);
  }
  async function moveLive(id: string, dir: -1 | 1) {
    const objs = props.objectives ?? [];
    const ids = [...objs].sort((a, b) => a.order - b.order).map((o) => o.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await mutate(() => reorderObjectives(props.behaviorMethodId as string, ids));
  }

  // Filas unificadas para render (borrador o en vivo).
  type Row = {
    key: string; name: string; description: string; direction: "GTE" | "LTE";
    targetValue: number; consecutiveSessions: number;
    status: "no_iniciado" | "en_progreso" | "logrado";
    onEdit: () => void; onRemove: () => void; onUp: () => void; onDown: () => void;
    canUp: boolean; canDown: boolean;
  };
  const rows: Row[] = isDraft
    ? draftValue.map((d, i) => ({
        key: `d${i}`, name: d.name, description: d.description, direction: d.direction,
        targetValue: d.targetValue, consecutiveSessions: d.consecutiveSessions, status: "no_iniciado",
        onEdit: () => setForm({ id: String(i), name: d.name, description: d.description, direction: d.direction, targetValue: String(d.targetValue), consecutiveSessions: String(d.consecutiveSessions) }),
        onRemove: () => removeDraft(i), onUp: () => moveDraft(i, -1), onDown: () => moveDraft(i, 1),
        canUp: i > 0, canDown: i < draftValue.length - 1,
      }))
    : [...(props.objectives ?? [])].sort((a, b) => a.order - b.order).map((o, i, arr) => ({
        key: o.id, name: o.name, description: o.description ?? "", direction: o.direction,
        targetValue: o.targetValue, consecutiveSessions: o.consecutiveSessions,
        status: displayStatus({ masteredAt: o.masteredAt }, { hasData: !!props.hasData }),
        onEdit: () => setForm({ id: o.id, name: o.name, description: o.description ?? "", direction: o.direction, targetValue: String(o.targetValue), consecutiveSessions: String(o.consecutiveSessions) }),
        onRemove: () => removeLive(o.id), onUp: () => moveLive(o.id, -1), onDown: () => moveLive(o.id, 1),
        canUp: i > 0, canDown: i < arr.length - 1,
      }));

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-medium">Objetivos de corto plazo</p>
        <p className="text-xs text-muted-foreground">Se trabajan en secuencia: hasta no dominar uno, el siguiente no se inicia.</p>
      </div>

      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.key} className="rounded border px-2 py-1.5 text-sm">
            <div className="flex items-center gap-2">
              <span className="flex-1 truncate">
                {r.name} · {r.direction === "GTE" ? "≥" : "≤"} {r.targetValue}{unit && ` ${unit}`} · {r.consecutiveSessions} sesiones
              </span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_CLASS[r.status]}`}>{STATUS_LABEL[r.status]}</span>
              <button type="button" onClick={r.onUp} disabled={!r.canUp} className="disabled:opacity-30" aria-label="Subir"><ArrowUp className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={r.onDown} disabled={!r.canDown} className="disabled:opacity-30" aria-label="Bajar"><ArrowDown className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={r.onEdit} aria-label="Editar"><Pencil className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={r.onRemove} className="hover:text-destructive" aria-label="Borrar"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
            {r.description && <div className="mt-0.5 text-xs text-muted-foreground">{r.description}</div>}
          </li>
        ))}
      </ul>
      {!isDraft && (
        <p className="text-xs text-muted-foreground">
          Las fechas de inicio y fin de cada objetivo las calcula la app con los datos de las sesiones (cuándo se cumple cada criterio).
        </p>
      )}

      <div
        className="flex flex-wrap items-end gap-2 rounded border border-dashed p-2"
        onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
      >
        <Input placeholder="Nombre (ej. Objetivo a corto plazo 1)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-8 w-48" />
        <Input placeholder="Descripción (opcional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="h-8 w-56" />
        <div className="flex items-center gap-1">
          <span className="text-xs text-muted-foreground">Criterio</span>
          <select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value as "GTE" | "LTE" })} className="h-8 rounded-md border px-2 text-sm">
            <option value="GTE">≥</option>
            <option value="LTE">≤</option>
          </select>
          <Input type="number" placeholder="valor" value={form.targetValue} onChange={(e) => setForm({ ...form, targetValue: e.target.value })} className="h-8 w-20" />
          {unit && <span className="text-xs text-muted-foreground">{unit}</span>}
        </div>
        <div className="flex items-center gap-1">
          <span className="text-xs text-muted-foreground">Nº sesiones</span>
          <Input type="number" placeholder="3" value={form.consecutiveSessions} onChange={(e) => setForm({ ...form, consecutiveSessions: e.target.value })} className="h-8 w-16" />
        </div>
        <Button type="button" size="sm" className="h-8" onClick={save} disabled={pending || !form.name || form.targetValue === ""}>
          {form.id !== null ? "Guardar" : <><Plus className="h-3.5 w-3.5" /> Agregar</>}
        </Button>
        {form.id !== null && <Button type="button" variant="ghost" size="sm" className="h-8" onClick={() => setForm({ id: null, ...empty })}>Cancelar</Button>}
        {error && <p className="w-full text-xs text-destructive">{error}</p>}
      </div>
    </div>
  );
}
