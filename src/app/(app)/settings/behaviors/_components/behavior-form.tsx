"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { createBehavior, updateBehavior, deleteBehavior } from "@/server/behavior-catalog";
import { mutate } from "@/lib/offline-client";
import {
  OPERATIONAL_DEFINITION_TEMPLATES,
  findOperationalDefinitionTemplate,
} from "@/lib/behaviors/operational-definition-templates";

type Behavior = {
  id: string;
  name: string;
  description: string | null;
  topographicalDefinition: string | null;
  examples: string | null;
  nonExamples: string | null;
  usageCount: number;
};

type DefinitionFields = {
  name: string;
  description: string;
  topographicalDefinition: string;
  examples: string;
  nonExamples: string;
};

const EMPTY: DefinitionFields = {
  name: "",
  description: "",
  topographicalDefinition: "",
  examples: "",
  nonExamples: "",
};

export function CreateBehaviorForm() {
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [templateId, setTemplateId] = React.useState("");
  const [fields, setFields] = React.useState<DefinitionFields>(EMPTY);

  function applyTemplate(id: string) {
    setTemplateId(id);
    const t = findOperationalDefinitionTemplate(id);
    if (!t) return;
    // Prellena la definición operacional; conserva la descripción ya escrita.
    setFields((f) => ({
      ...f,
      name: t.name,
      topographicalDefinition: t.topographicalDefinition,
      examples: t.examples,
      nonExamples: t.nonExamples,
    }));
  }

  function set<K extends keyof DefinitionFields>(key: K, value: string) {
    setFields((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const result = await mutate(() => createBehavior(new FormData(e.currentTarget)));
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Conducta agregada");
    setFields(EMPTY);
    setTemplateId("");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border p-4">
      <div className="space-y-1">
        <Label htmlFor="new-template" className="text-xs">Plantilla de definición operacional</Label>
        <Select
          id="new-template"
          value={templateId}
          onChange={(e) => applyTemplate(e.target.value)}
        >
          <option value="">— Empezar en blanco —</option>
          {OPERATIONAL_DEFINITION_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </Select>
        <p className="text-xs text-muted-foreground">
          Elige una conducta estándar para prellenar los campos; luego ajústala.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="new-name" className="text-xs">Nombre *</Label>
          <Input
            id="new-name"
            name="name"
            required
            maxLength={100}
            placeholder="Ej: Golpes a pares"
            value={fields.name}
            onChange={(e) => set("name", e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="new-description" className="text-xs">Descripción / notas breves</Label>
          <Input
            id="new-description"
            name="description"
            maxLength={500}
            placeholder="Opcional"
            value={fields.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="new-topo" className="text-xs">Definición topográfica estricta</Label>
        <Textarea
          id="new-topo"
          name="topographicalDefinition"
          rows={2}
          maxLength={1000}
          placeholder="Qué cuenta y qué no como la conducta (observable y medible)…"
          value={fields.topographicalDefinition}
          onChange={(e) => set("topographicalDefinition", e.target.value)}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="new-examples" className="text-xs">Ejemplos (sí cuenta)</Label>
          <Textarea
            id="new-examples"
            name="examples"
            rows={2}
            maxLength={1000}
            placeholder="Ej: patear, tirarse al suelo…"
            value={fields.examples}
            onChange={(e) => set("examples", e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="new-nonexamples" className="text-xs">No-ejemplos (no cuenta)</Label>
          <Textarea
            id="new-nonexamples"
            name="nonExamples"
            rows={2}
            maxLength={1000}
            placeholder="Ej: ignorar al adulto…"
            value={fields.nonExamples}
            onChange={(e) => set("nonExamples", e.target.value)}
          />
        </div>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={loading} size="sm">
        <Plus className="h-4 w-4" /> {loading ? "Agregando…" : "Agregar conducta"}
      </Button>
    </form>
  );
}

export function BehaviorRow({ behavior }: { behavior: Behavior }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const result = await mutate(() => updateBehavior(behavior.id, new FormData(e.currentTarget)));
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Conducta actualizada");
    setEditing(false);
    router.refresh();
  }

  async function onDelete() {
    if (behavior.usageCount > 0) {
      if (!confirm(`Esta conducta está usada por ${behavior.usageCount} objetivos a largo plazo. ¿Eliminar igual? Los existentes conservan el nombre como snapshot.`)) return;
    } else {
      if (!confirm(`¿Eliminar "${behavior.name}"?`)) return;
    }
    setPending(true);
    const result = await mutate(() => deleteBehavior(behavior.id));
    setPending(false);
    if (!result.ok) {
      toast.error(result.error ?? "Error");
      return;
    }
    toast.success("Conducta eliminada");
    router.refresh();
  }

  if (editing) {
    return (
      <form onSubmit={onSubmit} className="space-y-3 px-3 py-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <Input name="name" defaultValue={behavior.name} required maxLength={100} placeholder="Nombre *" />
          <Input name="description" defaultValue={behavior.description ?? ""} maxLength={500} placeholder="Descripción / notas breves" />
        </div>
        <Textarea
          name="topographicalDefinition"
          defaultValue={behavior.topographicalDefinition ?? ""}
          rows={2}
          maxLength={1000}
          placeholder="Definición topográfica estricta"
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <Textarea name="examples" defaultValue={behavior.examples ?? ""} rows={2} maxLength={1000} placeholder="Ejemplos (sí cuenta)" />
          <Textarea name="nonExamples" defaultValue={behavior.nonExamples ?? ""} rows={2} maxLength={1000} placeholder="No-ejemplos (no cuenta)" />
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex gap-1">
          <Button type="submit" size="sm" disabled={pending}>
            <Save className="h-4 w-4" /> Guardar
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
            <X className="h-4 w-4" /> Cancelar
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{behavior.name}</p>
        {behavior.topographicalDefinition ? (
          <p className="truncate text-xs text-muted-foreground">{behavior.topographicalDefinition}</p>
        ) : behavior.description ? (
          <p className="truncate text-xs text-muted-foreground">{behavior.description}</p>
        ) : null}
      </div>
      <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
        {behavior.usageCount} en uso
      </span>
      <div className="flex gap-1">
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)} disabled={pending}>
          Editar
        </Button>
        <Button variant="ghost" size="sm" onClick={onDelete} disabled={pending}>
          Eliminar
        </Button>
      </div>
    </div>
  );
}
