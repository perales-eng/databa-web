/**
 * Auto-recuperación ante ChunkLoadError.
 *
 * Un ChunkLoadError significa casi siempre "version skew": el cliente está
 * corriendo HTML/JS de un build viejo (servido stale por el SW o por cache del
 * browser) y pide un chunk que el deploy nuevo ya reemplazó (404). La cura es
 * limpiar los caches y recargar para traer el build actual.
 *
 * Guardamos un timestamp en sessionStorage para no entrar en un loop de
 * recargas si el error persiste (p.ej. un bug real, no skew): recuperamos como
 * mucho una vez cada 20s; si vuelve a pasar, dejamos que el error se muestre.
 *
 * Devuelve true si disparó la recuperación (el caller no debería renderizar).
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = (error as { name?: string }).name ?? "";
  const message = (error as { message?: string }).message ?? "";
  return (
    name === "ChunkLoadError" ||
    /ChunkLoadError|Loading chunk \d+ failed|Failed to load chunk|error loading dynamically imported module/i.test(
      message,
    )
  );
}

export function maybeHealChunkError(error: unknown): boolean {
  if (typeof window === "undefined") return false;
  if (!isChunkLoadError(error)) return false;
  // Sin red no tiene sentido recargar (no vamos a traer nada nuevo).
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;

  const KEY = "chunk-heal-ts";
  const last = Number(sessionStorage.getItem(KEY) ?? "0");
  if (Date.now() - last < 20_000) return false; // ya intentamos hace poco
  sessionStorage.setItem(KEY, String(Date.now()));

  void (async () => {
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // seguimos igual al reload
    }
    window.location.reload();
  })();
  return true;
}
