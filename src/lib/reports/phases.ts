/**
 * Fecha del dataset a la que se ancla la línea de una fase: la primera fecha
 * (ordenada asc, formato YYYY-MM-DD) que sea >= startDate. Si no hay ninguna
 * (la fase arranca después de todos los datos) devuelve null y no se dibuja.
 * Las comparaciones son de strings YYYY-MM-DD (orden lexicográfico = cronológico).
 */
export function phaseAnchorDate(
  sortedDates: string[],
  startDate: string,
): string | null {
  for (const d of sortedDates) {
    if (d >= startDate) return d;
  }
  return null;
}
