// datABA service worker — Fase 3A v3: cachea HTML full y RSC payloads.
//
// Next.js app router hace dos tipos de fetches para la misma ruta:
//  1. Hard load (reload / typed URL): navigation request, devuelve HTML completo.
//  2. Soft load (<Link> click): fetch con header "rsc: 1", devuelve RSC payload.
//
// Ambos son necesarios para navegar offline. Antes solo cachéabamos (1), por
// eso al clickear links offline fallaba y veías "sin conexión".
//
// Privacy: ante logout, la app manda postMessage({type: "purge-user-cache"}).

const ASSETS_CACHE = "databa-assets-v13";
const HTML_CACHE = "databa-html-v13";

// Seed de "medir sesión temp": una URL que el server renderiza como shell
// client-only (idéntico para cualquier tempId). Cacheamos ese response una
// vez online y después, offline, lo servimos para cualquier
// /sessions/temp-<uuid>/measure. La URL concreta es arbitraria mientras su
// id arranque con "temp-" (así el server page corta temprano con TempMeasure).
const TEMP_MEASURE_SEED_PATH = "/sessions/temp-__seed__/measure";
const TEMP_MEASURE_RX = /^\/sessions\/temp-[^/]+\/measure$/;

const PRECACHE_URLS = [
  "/offline.html",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/manifest.webmanifest",
];

// Rutas no cacheables: auth y registro público (su contenido depende del
// estado de login).
const HTML_BLOCKLIST = [/^\/api\//, /^\/auth\//, /\/signup/, /^\/login/];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(ASSETS_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([ASSETS_CACHE, HTML_CACHE]);
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (data.type === "purge-user-cache") {
    event.waitUntil(caches.delete(HTML_CACHE));
  }
  if (data.type === "purge-html-cache") {
    // Invalida HTML cacheado tras sincronizar operaciones offline, para que
    // el próximo router.refresh() traiga data fresca del server.
    event.waitUntil(caches.delete(HTML_CACHE));
  }
  if (data.type === "skip-waiting") {
    self.skipWaiting();
  }
});

function isHtmlBlocked(pathname) {
  return HTML_BLOCKLIST.some((rx) => rx.test(pathname));
}

/** Detecta si la request es un fetch RSC de Next.js (soft navigation). */
function isRscRequest(req) {
  // Next 16 marca RSC fetches con el header `rsc: 1` (o `next-router-prefetch`).
  const rscHeader = req.headers.get("rsc") || req.headers.get("Next-Router-Prefetch");
  return !!rscHeader;
}

/** Detecta navegaciones full-page (reload, URL directa). */
function isFullNavigation(req) {
  return req.mode === "navigate" || req.destination === "document";
}

/**
 * Clave de cache: separamos HTML full y RSC payloads para el mismo pathname.
 *
 * Usamos un query param __rsc=1 porque el constructor de Request() normaliza
 * y descarta los hash fragments (#...), lo que haría que ambos tipos chocaran
 * en la misma entrada. Los query params sí se preservan y la Cache API los
 * usa para discriminar por default (ignoreSearch=false).
 *
 * Esta URL es puramente una clave interna del cache — el browser nunca la ve.
 */
function cacheKey(url, isRsc) {
  // Incluir el QUERY STRING (ej. /reports?tab=method) — es parte de la identidad
  // de la página. Sin esto, todas las variantes de ?tab / filtros colisionaban en
  // UNA sola entrada de cache y el SW servía contenido de otra pestaña / stale
  // (las pestañas no cambiaban). El hash (#...) ya lo descarta el constructor de
  // Request(), así que no choca con el sufijo __sw_rsc.
  const base = url.origin + url.pathname + url.search;
  const sep = url.search ? "&" : "?";
  const suffix = isRsc ? `${sep}__sw_rsc=1` : "";
  return new Request(base + suffix);
}

/**
 * Al cachear una navegación, precalienta en background la variante HERMANA de
 * la MISMA página: si acabamos de guardar el RSC (soft-nav), traemos el
 * HTML-full; y viceversa. Así cualquier página visitada queda disponible
 * offline para los DOS tipos de navegación:
 *  - soft-nav (<Link>/router): pide RSC.
 *  - navegación dura (recarga, relanzamiento de PWA, window.location): pide
 *    HTML-full. Sin la variante hermana, la navegación dura offline caía a
 *    offline.html aunque la página ya se hubiera visto.
 *
 * El SW no intercepta sus propios fetch(), así que esto no recursiona. Es
 * best-effort: si falla (p.ej. offline), el próximo online lo reintenta.
 * Ignoramos respuestas redirigidas: servir una response `redirected` a una
 * navegación tira TypeError en el browser.
 */
async function warmSibling(cache, url, servedRsc) {
  const siblingIsRsc = !servedRsc;
  const siblingKey = cacheKey(url, siblingIsRsc);
  if (await cache.match(siblingKey)) return; // ya cacheada
  try {
    const res = await fetch(url.origin + url.pathname + url.search, {
      credentials: "same-origin",
      headers: siblingIsRsc ? { rsc: "1" } : {},
    });
    if (res.ok && !res.redirected) {
      await cache.put(siblingKey, res.clone()).catch(() => {});
    }
  } catch {
    // best-effort
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Assets de build inmutables (chunks JS, CSS). Cache-first, SIN mirar
  // req.destination: los prefetch de Next pueden tener destination "" y se
  // escapaban del handler de assets por-destino, quedando sin cachear. Si una
  // ruta se visita por primera vez OFFLINE y su chunk no está cacheado, el
  // import() falla con ChunkLoadError → "algo salió mal". Al cachear acá todo
  // lo que se pidió alguna vez online, la navegación offline no revienta.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(ASSETS_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res.ok) cache.put(req, res.clone()).catch(() => {});
          return res;
        } catch {
          return cached || Response.error();
        }
      }),
    );
    return;
  }

  const fullNav = isFullNavigation(req);
  const rsc = isRscRequest(req);
  // El prewarm del cliente NO es una navegación real: fetch() tiene mode
  // "cors" y destination "", así que isFullNavigation() no lo detecta y, sin
  // esta marca, el SW ignoraría la request y nunca cachearía la variante
  // HTML-full del seed (la clave SIN sufijo __sw_rsc). Esa es justo la que
  // necesita una navegación full-page offline (recarga/relanzamiento de PWA).
  // Mantenemos rsc=false para que cacheKey() guarde la variante sin sufijo.
  const prewarmHtml = !rsc && req.headers.get("x-sw-prewarm") === "1";

  // Páginas protegidas (navegación o RSC): stale-while-revalidate contra HTML_CACHE.
  if (fullNav || rsc || prewarmHtml) {
    if (isHtmlBlocked(url.pathname)) {
      event.respondWith(
        fetch(req).catch(() => (fullNav ? caches.match("/offline.html") : Response.error())),
      );
      return;
    }

    event.respondWith(
      (async () => {
        const cache = await caches.open(HTML_CACHE);
        const key = cacheKey(url, rsc);
        const cached = await cache.match(key);

        // STALE-WHILE-REVALIDATE: servimos el cache AL INSTANTE (rápido, sin
        // depender de los tiempos de Vercel) y revalidamos en background. Esto
        // es seguro contra el skew gracias a dos redes aparte: (1) el header
        // no-store del origin → la revalidación trae HTML fresco sin edge-stale;
        // (2) el auto-heal del error boundary → si un cache viejo pide un chunk
        // ya purgado (ChunkLoadError), limpia caches y recarga una vez.
        const networkPromise = fetch(req)
          .then((res) => {
            // Solo cachear 2xx. No validamos content-type porque los RSC
            // payloads usan "text/x-component" y los HTML usan "text/html".
            if (res.ok) {
              cache.put(key, res.clone()).catch(() => {});
              // Precalentar la variante hermana (RSC↔HTML-full) de la página.
              event.waitUntil(warmSibling(cache, url, rsc));
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached; // instante
        }

        const fresh = await networkPromise;
        if (fresh) return fresh;

        // Fallback especial para /sessions/temp-*/measure: la URL concreta
        // nunca fue vista por el server (la generó el cliente al crear
        // offline). Pero el seed debería estar cacheado desde prefetch.
        if (TEMP_MEASURE_RX.test(url.pathname)) {
          const seedKey = cacheKey(
            new URL(TEMP_MEASURE_SEED_PATH, url.origin),
            rsc,
          );
          const seed = await cache.match(seedKey);
          if (seed) return seed;
        }

        // Último recurso: si es navigation full, servir offline.html.
        // Si es RSC, devolver error — Next va a mostrar su propia pantalla.
        if (fullNav) {
          const fallback = await caches.match("/offline.html");
          return fallback || new Response("Offline", { status: 503 });
        }
        return Response.error();
      })(),
    );
    return;
  }

  // Assets estáticos (script, style, image, font): stale-while-revalidate.
  if (["style", "script", "image", "font"].includes(req.destination)) {
    event.respondWith(
      caches.open(ASSETS_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const network = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
  }
});
