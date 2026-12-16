"use client";

import * as React from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mutate } from "@/lib/offline-client";
import { displayStatus } from "@/lib/reports/objectives";
import {
  createObjective, updateObjective, deleteObjective, reorderObjectives, setObjectivesMode,
} from "@/server/objectives";

type Obj = {
  id: string; name: string; description: string | null;
  direction: "GTE" | "LTE"; targetValue: number; consecutiveSessions: number;
  order: number; masteredAt: string | null;
};
type Mode = "sequential" | "parallel";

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

export function ObjectiveManager({
  behaviorMethodId, objectives, mode, methodType, hasData,
}: {
  behaviorMethodId: string; objectives: Obj[]; mode: Mode;
  methodType: string; hasData: boolean;
}) {
  const [form, setForm] = React.useState<FormState>({ id: null, ...empty });
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const unit = UNIT[methodType] ?? "";

  async function save() {
    setPending(true); setError(null);
    const payload = {
      name: form.name,
      description: form.description,
      direction: form.direction,
      targetValue: Number(form.targetValue),
      consecutiveSessions: Number(form.consecutiveSessions),
    };
    const res = form.id
      ? await mutate(() => updateObjective(form.id as string, payload))
      : await mutate(() => createObjective({ behaviorMethodId, ...payload }));
    setPending(false);
    if (!res.ok) { setError(res.error); return; }
    setForm({ id: null, ...empty });
  }

  async function remove(id: string) { await mutate(() => deleteObjective(id)); }

  async function move(id: string, dir: -1 | 1) {
    const ids = [...objectives].sort((a, b) => a.order - b.order).map((o) => o.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await mutate(() => reorderObjectives(behaviorMethodId, ids));
  }

  async function toggleMode() {
    await mutate(() => setObjectivesMode(behaviorMethodId, mode === "sequential" ? "parallel" : "sequential"));
  }

  const sorted = [...objectives].sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Objetivos de corto plazo</p>
        <Button type="button" variant="outline" size="sm" className="h-7" onClick={toggleMode}>
          Modo: {mode === "sequential" ? "Secuencial" : "Paralelo"}
        </Button>
      </div>

      <ul className="space-y-1">
        {sorted.map((o, idx) => {
          const st = displayStatus({ masteredAt: o.masteredAt }, { hasData });
          return (
            <li key={o.id} className="rounded border px-2 py-1.5 text-sm">
              <div className="flex items-center gap-2">
                <span className="flex-1 truncate">
                  {o.name} · {o.direction === "GTE" ? "≥" : "≤"} {o.targetValue}{unit && ` ${unit}`} · {o.consecutiveSessions} sesiones
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_CLASS[st]}`}>{STATUS_LABEL[st]}</span>
                <button type="button" onClick={() => move(o.id, -1)} disabled={idx === 0} className="disabled:opacity-30" aria-label="Subir"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => move(o.id, 1)} disabled={idx === sorted.length - 1} className="disabled:opacity-30" aria-label="Bajar"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => setForm({ id: o.id, name: o.name, description: o.description ?? "", direction: o.direction, targetValue: String(o.targetValue), consecutiveSessions: String(o.consecutiveSessions) })} aria-label="Editar"><Pencil className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => remove(o.id)} className="hover:text-destructive" aria-label="Borrar"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              {o.description && <div className="mt-0.5 text-xs text-muted-foreground">{o.description}</div>}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        Las fechas de inicio y fin de cada objetivo las calcula la app con los datos de las sesiones (cuándo se cumple cada criterio).
      </p>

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
          {form.id ? "Guardar" : <><Plus className="h-3.5 w-3.5" /> Agregar</>}
        </Button>
        {form.id && <Button type="button" variant="ghost" size="sm" className="h-8" onClick={() => setForm({ id: null, ...empty })}>Cancelar</Button>}
        {error && <p className="w-full text-xs text-destructive">{error}</p>}
      </div>
    </div>
  );
}
