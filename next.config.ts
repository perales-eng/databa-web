import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // El service worker NUNCA debe cachearse: si el CDN o browser retienen
        // una versión vieja, los usuarios nunca reciben updates del SW y
        // quedan trabados con cache HTML obsoleto. Forzamos revalidación.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        // El shell/HTML y RSC de la app NO deben edge-cachearse. Si un edge de
        // Vercel retiene HTML de un build viejo, ese HTML referencia chunks que
        // el deploy nuevo ya purgó (404) → ChunkLoadError para los usuarios de
        // esa región, incluso en incógnito. Con no-store el edge siempre va al
        // origin → HTML fresco que referencia los chunks actuales. Los assets
        // inmutables (/_next/static) quedan afuera del match y siguen cacheados.
        // (El SW cachea aparte con la Cache API para offline; no-store no lo
        // afecta.)
        source:
          "/((?!_next/static|_next/image|favicon\\.ico|sw\\.js|manifest\\.webmanifest|offline\\.html|.*\\.(?:js|css|map|svg|png|jpg|jpeg|gif|webp|ico|woff2?|ttf)$).*)",
        headers: [
          { key: "Cache-Control", value: "private, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
