"use client";

import * as React from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil, Star } from "lucide-react";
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
  startDate: string | null; endDate: string | null; isLongTerm: boolean;
};
type Mode = "sequential" | "parallel";

type FormState = {
  id: string | null; name: string; description: string; direction: "GTE" | "LTE";
  targetValue: string; consecutiveSessions: string; startDate: string; endDate: string; isLongTerm: boolean;
};
const empty: Omit<FormState, "id"> = {
  name: "", description: "", direction: "GTE", targetValue: "", consecutiveSessions: "3",
  startDate: "", endDate: "", isLongTerm: false,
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
      startDate: form.startDate || undefined,
      endDate: form.endDate || undefined,
      isLongTerm: form.isLongTerm,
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
        <Button variant="outline" size="sm" className="h-7" onClick={toggleMode}>
          Modo: {mode === "sequential" ? "Secuencial" : "Paralelo"}
        </Button>
      </div>

      <ul className="space-y-1">
        {sorted.map((o, idx) => {
          const st = displayStatus({ masteredAt: o.masteredAt }, { hasData });
          return (
            <li key={o.id} className={`rounded border px-2 py-1.5 text-sm ${o.isLongTerm ? "border-primary bg-primary/5" : ""}`}>
              <div className="flex items-center gap-2">
                <span className="flex-1 truncate">
                  {o.isLongTerm && <Star className="mr-1 inline h-3.5 w-3.5 text-primary" aria-label="Objetivo a largo plazo" />}
                  {o.name} · {o.direction === "GTE" ? "≥" : "≤"} {o.targetValue}{unit && ` ${unit}`} · {o.consecutiveSessions} sesiones
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_CLASS[st]}`}>{STATUS_LABEL[st]}</span>
                <button type="button" onClick={() => move(o.id, -1)} disabled={idx === 0} className="disabled:opacity-30" aria-label="Subir"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => move(o.id, 1)} disabled={idx === sorted.length - 1} className="disabled:opacity-30" aria-label="Bajar"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => setForm({ id: o.id, name: o.name, description: o.description ?? "", direction: o.direction, targetValue: String(o.targetValue), consecutiveSessions: String(o.consecutiveSessions), startDate: o.startDate ?? "", endDate: o.endDate ?? "", isLongTerm: o.isLongTerm })} aria-label="Editar"><Pencil className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => remove(o.id)} className="hover:text-destructive" aria-label="Borrar"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              {(o.description || o.startDate || o.endDate) && (
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {o.description}
                  {(o.startDate || o.endDate) && (
                    <span className="ml-1">· {o.startDate ?? "…"} → {o.endDate ?? "…"}</span>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-end gap-2 rounded border border-dashed p-2">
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
        <label className="flex items-center gap-1 text-xs text-muted-foreground">Inicio
          <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="h-8 w-36" />
        </label>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">Fin
          <Input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="h-8 w-36" />
        </label>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={form.isLongTerm} onChange={(e) => setForm({ ...form, isLongTerm: e.target.checked })} className="h-4 w-4 accent-primary" />
          ★ Objetivo a largo plazo
        </label>
        <Button size="sm" className="h-8" onClick={save} disabled={pending || !form.name || form.targetValue === ""}>
          {form.id ? "Guardar" : <><Plus className="h-3.5 w-3.5" /> Agregar</>}
        </Button>
        {form.id && <Button variant="ghost" size="sm" className="h-8" onClick={() => setForm({ id: null, ...empty })}>Cancelar</Button>}
        {error && <p className="w-full text-xs text-destructive">{error}</p>}
      </div>
    </div>
  );
}
