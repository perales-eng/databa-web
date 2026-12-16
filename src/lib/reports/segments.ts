/**
 * Parte una serie de datos en segmentos por "límites de fase" (fechas), de modo
 * que la línea del gráfico NO conecte el último punto de una fase con el primero
 * de la siguiente (pertenecen a objetivos distintos). Cada punto recibe una clave
 * `seg{k}` con su valor sólo en el segmento que le corresponde (null en el resto),
 * para renderizar una <Line connectNulls={false}> por segmento.
 *
 * El segmento de un punto = cantidad de límites estrictamente anteriores a su fecha.
 * Así el punto que cae EN el límite (la sesión en que se cumplió el criterio) queda
 * en la fase que termina, y el siguiente ya pertenece a la fase nueva.
 * Fechas en YYYY-MM-DD (orden lexicográfico = cronológico).
 */
export type SegmentRow = { date: string; value: number } & Record<`seg${number}`, number | null>;

export function segmentSeries(
  rows: { date: string; value: number }[],
  boundaries: string[],
): { data: SegmentRow[]; keys: string[] } {
  const bounds = [...boundaries].sort();
  const segOf = (date: string) => bounds.filter((b) => b < date).length;

  let maxSeg = 0;
  const segIndexByRow = rows.map((r) => {
    const s = segOf(r.date);
    if (s > maxSeg) maxSeg = s;
    return s;
  });
  const keys = Array.from({ length: maxSeg + 1 }, (_, k) => `seg${k}`);

  const data = rows.map((r, i) => {
    const row = { date: r.date, value: r.value } as SegmentRow;
    for (let k = 0; k <= maxSeg; k++) row[`seg${k}`] = segIndexByRow[i] === k ? r.value : null;
    return row;
  });

  return { data, keys };
}
