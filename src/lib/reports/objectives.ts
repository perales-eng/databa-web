export type ObjectiveDir = "GTE" | "LTE";

/**
 * Evalúa el criterio de dominio sobre la racha FINAL de puntos consecutivos que
 * cumplen (desde el más reciente hacia atrás). `met` = racha >= n. `metAtDate` =
 * fecha del punto más reciente cuando met (donde va la marca de dominio).
 * Los puntos vienen ordenados asc por fecha (como las tendencias).
 */
export function evaluateMastery(
  points: { date: string; value: number }[],
  direction: ObjectiveDir,
  targetValue: number,
  n: number,
): { met: boolean; streak: number; metAtDate: string | null } {
  const ok = (v: number) => (direction === "GTE" ? v >= targetValue : v <= targetValue);
  let streak = 0;
  for (let i = points.length - 1; i >= 0; i--) {
    if (ok(points[i].value)) streak++;
    else break;
  }
  const met = n > 0 && streak >= n;
  return { met, streak, metAtDate: met ? points[points.length - 1].date : null };
}

export type DisplayStatus = "no_iniciado" | "en_progreso" | "logrado";

/**
 * Estado para mostrar al usuario (aplica a objetivos de corto plazo y al Objetivo
 * a largo plazo destacado). "en progreso" apenas el programa arrancó (hay ≥1
 * medición) y aún no se cumplió el criterio; "logrado" cuando masteredAt está
 * seteado; "no iniciado" si todavía no hay datos.
 */
export function displayStatus(
  obj: { masteredAt: string | null },
  method: { hasData: boolean },
): DisplayStatus {
  if (obj.masteredAt) return "logrado";
  return method.hasData ? "en_progreso" : "no_iniciado";
}

export type ObjectiveState = "pending" | "active" | "mastered";

/**
 * Deriva el estado de cada objetivo (sin almacenarlo). Dominado = masteredAt set.
 * En "parallel" todos los no-dominados están activos. En "sequential" solo el de
 * menor `order` no-dominado está activo; el resto pendiente. Ordena por `order`.
 */
export function deriveObjectiveStates<T extends { order: number; masteredAt: string | null }>(
  objectives: T[],
  mode: "sequential" | "parallel",
): (T & { state: ObjectiveState })[] {
  const sorted = [...objectives].sort((a, b) => a.order - b.order);
  let activeAssigned = false;
  return sorted.map((o) => {
    if (o.masteredAt) return { ...o, state: "mastered" as const };
    if (mode === "parallel") return { ...o, state: "active" as const };
    if (!activeAssigned) {
      activeAssigned = true;
      return { ...o, state: "active" as const };
    }
    return { ...o, state: "pending" as const };
  });
}

/**
 * Deriva el estado de TODOS los STOs de un estudiante respetando el override del
 * LTG: los que tienen goalId se derivan por LTG (goalModes[goalId], ordenando por
 * goalOrder); los sueltos por método (methodModes[mid], ordenando por order, igual
 * que A). Reusa deriveObjectiveStates. Preserva el `order` original de cada STO.
 */
export function deriveStudentObjectiveStates<
  T extends {
    id: string; behaviorMethodId: string; goalId: string | null;
    order: number; goalOrder: number; masteredAt: string | null;
  },
>(
  objectives: T[],
  methodModes: Record<string, "sequential" | "parallel">,
  goalModes: Record<string, "sequential" | "parallel">,
): (T & { state: ObjectiveState })[] {
  const result: (T & { state: ObjectiveState })[] = [];

  const looseByMethod = new Map<string, T[]>();
  for (const o of objectives) {
    if (o.goalId != null) continue;
    const arr = looseByMethod.get(o.behaviorMethodId) ?? [];
    arr.push(o);
    looseByMethod.set(o.behaviorMethodId, arr);
  }
  for (const [mid, group] of looseByMethod) {
    result.push(...deriveObjectiveStates(group, methodModes[mid] ?? "parallel"));
  }

  const byGoal = new Map<string, T[]>();
  for (const o of objectives) {
    if (o.goalId == null) continue;
    const arr = byGoal.get(o.goalId) ?? [];
    arr.push(o);
    byGoal.set(o.goalId, arr);
  }
  for (const [gid, group] of byGoal) {
    const remapped = group.map((o) => ({ ...o, order: o.goalOrder }));
    const derived = deriveObjectiveStates(remapped, goalModes[gid] ?? "parallel");
    for (const d of derived) {
      const orig = group.find((g) => g.id === d.id)!;
      result.push({ ...d, order: orig.order });
    }
  }

  return result;
}

/** Progreso de un LTG a partir de sus STOs y el masteredAt del propio goal. */
export function goalProgress(
  objectives: { masteredAt: string | null }[],
  goalMasteredAt: string | null,
): { total: number; mastered: number; allMastered: boolean; suggestMastered: boolean } {
  const total = objectives.length;
  const mastered = objectives.filter((o) => o.masteredAt != null).length;
  const allMastered = total > 0 && mastered === total;
  return { total, mastered, allMastered, suggestMastered: allMastered && !goalMasteredAt };
}
