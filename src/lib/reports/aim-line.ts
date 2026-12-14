/**
 * "Aim line" (línea de meta inclinada): la trayectoria esperada de los datos desde
 * la línea base hacia el criterio de un objetivo. A diferencia de la meta horizontal
 * (que solo dice DÓNDE llegar), la aim line muestra A QUÉ RITMO, para ver de un
 * vistazo si los datos van adelantados o atrasados respecto a lo esperado.
 *
 * Anclaje:
 *  - fin: última fecha del dataset, al `targetValue` del objetivo.
 *  - inicio: si hay una fase con datos previos, el límite de esa fase (fase más
 *    temprana) al PROMEDIO de los puntos de línea base; si no, el primer punto.
 *
 * `phaseAnchors` son fechas ya ancladas al dataset (ver phaseAnchorDate). Todas las
 * fechas son YYYY-MM-DD (orden lexicográfico = cronológico). Devuelve null si no hay
 * al menos 2 puntos para trazar una recta.
 */
export function computeAimLine(
  sortedDates: string[],
  data: { date: string; value: number }[],
  phaseAnchors: string[],
  targetValue: number,
): { fromDate: string; fromValue: number; toDate: string; toValue: number } | null {
  if (data.length < 2) return null;

  const boundary =
    phaseAnchors.length > 0 ? [...phaseAnchors].sort()[0] : null;

  const baseline = boundary ? data.filter((d) => d.date < boundary) : [];

  let fromDate: string;
  let fromValue: number;
  if (boundary && baseline.length > 0) {
    fromDate = boundary;
    const mean = baseline.reduce((s, d) => s + d.value, 0) / baseline.length;
    fromValue = Math.round(mean * 100) / 100;
  } else {
    fromDate = data[0].date;
    fromValue = data[0].value;
  }

  const toDate = data[data.length - 1].date;
  if (fromDate === toDate) return null;

  return { fromDate, fromValue, toDate, toValue: targetValue };
}
