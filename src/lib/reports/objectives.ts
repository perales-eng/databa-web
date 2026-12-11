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
