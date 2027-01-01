/*!
 * Minimal Cross-Origin Isolation (COOP/COEP) service worker for GitHub Pages.
 * Unlocks SharedArrayBuffer & multi-threaded SIMD WASM without requiring server headers.
 * Cross-origin requests (e.g. noiz.ai/resource CDN, which already sends CORP: cross-origin)
 * bypass the service worker completely so large model streams incur zero proxy overhead.
 */
if (typeof window === "undefined") {
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

  self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.cache === "only-if-cached" && req.mode !== "same-origin") return;
    const url = new URL(req.url);
    // Only inject COOP/COEP headers on same-origin responses; let cross-origin CDN stream directly.
    if (url.origin !== self.location.origin) return;

    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.status === 0 || res.type === "opaque") return res;
          const headers = new Headers(res.headers);
          headers.set("Cross-Origin-Embedder-Policy", "require-corp");
          headers.set("Cross-Origin-Opener-Policy", "same-origin");
          headers.set("Cross-Origin-Resource-Policy", "cross-origin");
          return new Response(res.body, {
            status: res.status,
            statusText: res.statusText,
            headers,
          });
        })
        .catch((err) => {
          throw err;
        }),
    );
  });
} else {
  (() => {
    if (window.crossOriginIsolated) return;
    if (!window.isSecureContext || !("serviceWorker" in navigator)) return;
    const RELOAD_KEY = "unithroat-coi-reloaded";
    const scriptEl = document.currentScript;
    const swUrl = (scriptEl && scriptEl.src) || new URL("coi-serviceworker.js", document.baseURI).href;
    navigator.serviceWorker
      .register(swUrl)
      .then((reg) => {
        const triggerReload = () => {
          try {
            if (sessionStorage.getItem(RELOAD_KEY)) return;
            sessionStorage.setItem(RELOAD_KEY, "1");
          } catch {
            return;
          }
          window.location.reload();
        };
        if (reg.active && !navigator.serviceWorker.controller) {
          triggerReload();
        } else {
          reg.addEventListener("updatefound", () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (installing.state === "activated" && !window.crossOriginIsolated) {
                triggerReload();
              }
            });
          });
        }
      })
      .catch(() => {
        // Service worker unavailable (e.g. private browsing / restricted iframe); gracefully stay on 1-thread WASM.
      });
  })();
}
