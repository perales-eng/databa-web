"use client";

import * as React from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mutate } from "@/lib/offline-client";
import { deriveStudentObjectiveStates, goalProgress, type ObjectiveState } from "@/lib/reports/objectives";
import type { GoalDTO, StudentObjectiveDTO } from "@/server/queries-reports";
import {
  createGoal, updateGoal, deleteGoal, setGoalMode, reorderGoals,
  assignObjectiveToGoal, unassignObjective, reorderGoalObjectives, markGoalMastered,
} from "@/server/goals";

type Mode = "sequential" | "parallel";
type GoalForm = { id: string | null; name: string; description: string; targetDate: string; mode: Mode };
const emptyGoal: Omit<GoalForm, "id"> = { name: "", description: "", targetDate: "", mode: "parallel" };
const todayISO = () => new Date().toISOString().slice(0, 10);

export function GoalManager({
  studentId, goals, objectives,
}: { studentId: string; goals: GoalDTO[]; objectives: StudentObjectiveDTO[] }) {
  const [form, setForm] = React.useState<GoalForm>({ id: null, ...emptyGoal });
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Estados derivados goal-first (para mostrar activo/pendiente/dominado por STO).
  const methodModes: Record<string, Mode> = {}; // los sueltos no se muestran acá; vacío basta
  const goalModes: Record<string, Mode> = Object.fromEntries(goals.map((g) => [g.id, g.mode]));
  const states = deriveStudentObjectiveStates(objectives, methodModes, goalModes);
  const stateById = new Map(states.map((s) => [s.id, s.state as ObjectiveState]));

  async function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setPending(true); setError(null);
    const res = await mutate(fn);
    setPending(false);
    if (!res.ok) setError(res.error ?? "Error");
    return res.ok;
  }

  async function saveGoal() {
    const payload = { name: form.name, description: form.description, targetDate: form.targetDate };
    const ok = form.id
      ? await run(() => updateGoal(form.id!, payload))
      : await run(() => createGoal({ studentId, mode: form.mode, ...payload }));
    if (ok) { setForm({ id: null, ...emptyGoal }); setOpen(false); }
  }

  const goalObjectives = (g: GoalDTO) =>
    g.objectiveIds.map((id) => objectives.find((o) => o.id === id)).filter(Boolean) as StudentObjectiveDTO[];

  return (
    <div className="space-y-4">
      {goals.map((g, gi) => {
        const members = goalObjectives(g);
        const prog = goalProgress(members, g.masteredAt);
        return (
          <div key={g.id} className="rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-medium">
                  {g.name}
                  {g.masteredAt ? <span className="ml-2 text-xs text-emerald-600">✓ dominado {g.masteredAt}</span> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {prog.mastered}/{prog.total} STOs dominados{g.targetDate ? ` · meta ${g.targetDate}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" aria-label="Subir" disabled={gi === 0}
                  onClick={() => run(() => reorderGoals(studentId, move(goals.map((x) => x.id), gi, -1)))}><ArrowUp className="h-4 w-4" /></button>
                <button type="button" aria-label="Bajar" disabled={gi === goals.length - 1}
                  onClick={() => run(() => reorderGoals(studentId, move(goals.map((x) => x.id), gi, 1)))}><ArrowDown className="h-4 w-4" /></button>
                <button type="button" aria-label="Editar"
                  onClick={() => { setForm({ id: g.id, name: g.name, description: g.description ?? "", targetDate: g.targetDate ?? "", mode: g.mode }); setOpen(true); }}><Pencil className="h-4 w-4" /></button>
                <button type="button" aria-label="Borrar" className="hover:text-destructive"
                  onClick={() => run(() => deleteGoal(g.id))}><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-7"
                onClick={() => run(() => setGoalMode(g.id, g.mode === "sequential" ? "parallel" : "sequential"))}>
                Modo: {g.mode === "sequential" ? "Secuencial" : "Paralelo"}
              </Button>
              {prog.suggestMastered && (
                <Button size="sm" className="h-7" onClick={() => run(() => markGoalMastered(g.id, todayISO()))}>
                  <Check className="h-3 w-3" /> Marcar LTG dominado
                </Button>
              )}
            </div>

            {/* STOs asignados (orden del LTG; ↑↓ controla la secuencia en modo secuencial) */}
            {members.length > 0 && (
              <ul className="mt-2 space-y-1">
                {members.map((o, mi) => (
                  <li key={o.id} className="flex items-center gap-2 text-sm">
                    <button type="button" aria-label="Subir STO" disabled={mi === 0 || pending} className="disabled:opacity-30"
                      onClick={() => run(() => reorderGoalObjectives(g.id, move(members.map((m) => m.id), mi, -1)))}><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label="Bajar STO" disabled={mi === members.length - 1 || pending} className="disabled:opacity-30"
                      onClick={() => run(() => reorderGoalObjectives(g.id, move(members.map((m) => m.id), mi, 1)))}><ArrowDown className="h-3.5 w-3.5" /></button>
                    <span className="flex-1">
                      {o.behaviorName} · {o.name} · {stateById.get(o.id) ?? ""}
                    </span>
                    <button type="button" aria-label={`Quitar ${o.name}`} disabled={pending} className="text-muted-foreground hover:text-destructive"
                      onClick={() => run(() => unassignObjective(o.id))}><Trash2 className="h-3.5 w-3.5" /></button>
                  </li>
                ))}
              </ul>
            )}

            {/* STOs disponibles del estudiante para agregar al LTG */}
            {(() => {
              const available = objectives.filter((o) => o.goalId == null);
              const inOtherGoals = objectives.filter((o) => o.goalId != null && o.goalId !== g.id);
              if (available.length === 0 && inOtherGoals.length === 0) return null;
              return (
                <div className="mt-2 space-y-1 border-t pt-2">
                  {available.map((o) => (
                    <div key={o.id} className="flex items-center gap-2 text-sm">
                      <Button variant="outline" size="sm" className="h-6" disabled={pending}
                        onClick={() => run(() => assignObjectiveToGoal(o.id, g.id))}><Plus className="h-3 w-3" /> Agregar</Button>
                      <span>{o.behaviorName} · {o.name}</span>
                    </div>
                  ))}
                  {inOtherGoals.map((o) => (
                    <p key={o.id} className="text-xs text-muted-foreground line-through">{o.behaviorName} · {o.name} (en otro LTG)</p>
                  ))}
                </div>
              );
            })()}
          </div>
        );
      })}

      {!open && (
        <Button variant="outline" size="sm" onClick={() => { setForm({ id: null, ...emptyGoal }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> Nuevo objetivo de largo plazo
        </Button>
      )}

      {open && (
        <div className="space-y-2 rounded-lg border border-dashed p-3">
          <Input placeholder="Nombre (ej. Comunicación funcional)" value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input placeholder="Descripción (opcional)" value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex items-center gap-2">
            <Input type="date" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} className="w-40" />
            {!form.id && (
              <Button variant="outline" size="sm" onClick={() => setForm({ ...form, mode: form.mode === "sequential" ? "parallel" : "sequential" })}>
                Modo: {form.mode === "sequential" ? "Secuencial" : "Paralelo"}
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={saveGoal} disabled={pending || !form.name}>{pending ? "Guardando…" : "Guardar"}</Button>
            <Button variant="ghost" size="sm" onClick={() => { setForm({ id: null, ...emptyGoal }); setOpen(false); }}>Cancelar</Button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

// Mueve el elemento idx en la dirección dada (-1 arriba / +1 abajo) y devuelve el nuevo orden de ids.
function move(ids: string[], idx: number, dir: -1 | 1): string[] {
  const next = [...ids];
  const j = idx + dir;
  if (j < 0 || j >= next.length) return next;
  [next[idx], next[j]] = [next[j], next[idx]];
  return next;
}
