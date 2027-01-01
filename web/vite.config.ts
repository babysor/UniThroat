import { yearEnd } from "./year-end/plugin.ts";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const ROUTE_A_WEIGHTS_DIR = fileURLToPath(new URL("../weights", import.meta.url));
const ROUTE_A_WEIGHT_FILES = [
  "models.json",
  "b2_stft_analyzer.onnx",
  "c1_prosody.onnx",
  "c2_renderer.onnx",
  "mel_enroll.onnx",
] as const;
const ROUTE_A_WEIGHT_SET = new Set<string>(ROUTE_A_WEIGHT_FILES);

/** Serve ../weights/*.onnx + models.json at <base>/ut-clean/ in dev/preview and copy them to dist/ut-clean/ on build. */
function routeAWeightsPlugin(): Plugin {
  const middleware = (
    req: { url?: string },
    res: {
      statusCode: number;
      setHeader(name: string, value: string | number): void;
      end(chunk?: string): void;
    },
    next: () => void,
  ) => {
    const pathname = (req.url ?? "").split("?")[0];
    const match = /(?:^|\/)ut-clean\/([^/]+)$/.exec(pathname);
    if (!match || !ROUTE_A_WEIGHT_SET.has(match[1])) return next();
    const filePath = path.join(ROUTE_A_WEIGHTS_DIR, match[1]);
    if (!fs.existsSync(filePath)) return next();
    const stat = fs.statSync(filePath);
    res.statusCode = 200;
    res.setHeader(
      "Content-Type",
      match[1].endsWith(".json") ? "application/json; charset=utf-8" : "application/octet-stream",
    );
    res.setHeader("Content-Length", stat.size);
    fs.createReadStream(filePath).pipe(res as unknown as NodeJS.WritableStream);
  };

  return {
    name: "unithroat-route-a-weights",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
    writeBundle() {
      const targetDir = path.resolve(process.cwd(), "dist", "ut-clean");
      fs.mkdirSync(targetDir, { recursive: true });
      for (const file of ROUTE_A_WEIGHT_FILES) {
        const src = path.join(ROUTE_A_WEIGHTS_DIR, file);
        if (fs.existsSync(src)) {
          fs.cpSync(src, path.join(targetDir, file));
        }
      }
    },
  };
}

/** Compute short content hashes for all files in public/data so updated models bust browser Cache API & CDN automatically. */
function computeDataVersions(): Record<string, string> {
  const dataDir = path.resolve(process.cwd(), "public", "data");
  const versions: Record<string, string> = {};
  try {
    for (const entry of fs.readdirSync(dataDir, { withFileTypes: true })) {
      if (!entry.isFile() || entry.name.startsWith(".")) continue;
      const full = path.join(dataDir, entry.name);
      const hash = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex").slice(0, 10);
      versions[entry.name] = hash;
    }
  } catch {
    // public/data absent in minimal environments
  }
  return versions;
}

/** Compute short content hashes for heavy static binaries served via hash-addressed CDN URLs. */
function computeAssetVersions(): Record<string, string> {
  const rootDir = process.cwd();
  const candidates: Array<[string, string]> = [
    ["c2_renderer.onnx", path.join(ROUTE_A_WEIGHTS_DIR, "c2_renderer.onnx")],
    ["c1_prosody.onnx", path.join(ROUTE_A_WEIGHTS_DIR, "c1_prosody.onnx")],
    ["b2_stft_analyzer.onnx", path.join(ROUTE_A_WEIGHTS_DIR, "b2_stft_analyzer.onnx")],
    ["mel_enroll.onnx", path.join(ROUTE_A_WEIGHTS_DIR, "mel_enroll.onnx")],
    [
      "ort-wasm-simd-threaded.jsep.wasm",
      path.join(rootDir, "node_modules", "onnxruntime-web", "dist", "ort-wasm-simd-threaded.jsep.wasm"),
    ],
    ["tongue-bp3d.glb", path.join(rootDir, "public", "models", "tongue-bp3d.glb")],
  ];
  const versions: Record<string, string> = {};
  for (const [key, fullPath] of candidates) {
    try {
      if (fs.existsSync(fullPath)) {
        versions[key] = crypto.createHash("sha256").update(fs.readFileSync(fullPath)).digest("hex").slice(0, 10);
      }
    } catch {
      // Optional binary absent in minimal environments
    }
  }
  return versions;
}

function htmlRoutingPlugin(): Plugin {
  const rootDir = process.cwd();
  const publicDir = path.resolve(rootDir, "public");
  const distDir = path.resolve(rootDir, "dist");
  const hillDir = path.resolve(rootDir, "..", "out", "hill");

  const resolveFileUnder = (base: string, rel: string): string | null => {
    const resolved = path.resolve(base, rel);
    if (!resolved.startsWith(base + path.sep) && resolved !== base) return null;
    try {
      return fs.statSync(resolved).isFile() ? resolved : null;
    } catch {
      return null;
    }
  };
  const existsUnder = (base: string, rel: string): boolean => resolveFileUnder(base, rel) !== null;

  const attachMiddleware = (
    middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => void },
    isPreview: boolean,
  ) => {
    middlewares.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      const rawUrl = req.url ?? "/";
      const qIdx = rawUrl.indexOf("?");
      const rawPath = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
      const query = qIdx >= 0 ? rawUrl.slice(qIdx) : "";

      let pathname = rawPath;
      try {
        pathname = decodeURIComponent(rawPath);
      } catch {
        return next();
      }

      // Map /plugin and /plugin/ cleanly to public/plugin/index.html instead of SPA fallback.
      if (pathname === "/plugin" || pathname === "/plugin/") {
        req.url = `/plugin/index.html${query}`;
        return next();
      }

      // Support directory URLs under out/hill/ (e.g. /bio2-listen, /bio2-listen/, /prosody-poc, /kokoro-ceiling)
      // when chimera-mux forwards non-file directory paths to Vite. Inject <base href="/<dir>/"> so relative
      // audio/wav assets resolve even when chimera-mux's urllib proxy serves /bio2-listen without a trailing slash.
      if (!isPreview && pathname !== "/" && !pathname.endsWith(".html")) {
        const dirRel = pathname.replace(/^\/+|\/+$/g, "");
        if (dirRel) {
          const hillHtml =
            resolveFileUnder(hillDir, path.join(dirRel, "index.html")) ??
            resolveFileUnder(hillDir, path.join(dirRel, "listen.html"));
          if (hillHtml) {
            let html = fs.readFileSync(hillHtml, "utf8");
            const safeDir = dirRel.replace(/["<>]/g, "");
            if (!/<base\b/i.test(html)) {
              const baseTag = `<base href="/${safeDir}/" />`;
              html = /<head[^>]*>/i.test(html)
                ? html.replace(/<head[^>]*>/i, (m) => `${m}\n${baseTag}`)
                : `${baseTag}\n${html}`;
            }
            const body = Buffer.from(html, "utf8");
            res.statusCode = 200;
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.setHeader("Cache-Control", "no-cache");
            res.setHeader("Content-Length", String(body.length));
            res.end(req.method === "HEAD" ? undefined : body);
            return;
          }
        }
      }

      // Never silently rewrite missing *.html pages to the SPA index.html.
      if (pathname.endsWith(".html")) {
        const rel = pathname.replace(/^\/+/, "");
        const found = isPreview
          ? existsUnder(distDir, rel)
          : existsUnder(rootDir, rel) || existsUnder(publicDir, rel);
        if (!found) {
          const safePath = pathname.replace(/[<>&"]/g, (ch) =>
            ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[ch] ?? ch,
          );
          res.statusCode = 404;
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(
            `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>404 Not Found</title>` +
              `<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07090d;color:#e4ebf5;font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace}` +
              `main{max-width:520px;padding:28px 32px;border:1px solid #1e2836;background:#0c1118;border-radius:6px}` +
              `h1{margin:0 0 8px;font-size:16px;color:#ff6b72}code{color:#8be9fd}a{color:#7ee787;text-decoration:none}a:hover{text-decoration:underline}</style></head>` +
              `<body><main><h1>404 · HTML Not Found</h1><p>Requested page <code>${safePath}</code> does not exist on disk.</p>` +
              `<p><a href="/">← Back to UniThroat Studio</a></p></main></body></html>`,
          );
          return;
        }
      }

      next();
    });
  };

  return {
    name: "chimera-html-routing",
    configureServer(server) {
      attachMiddleware(server.middlewares, false);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares, true);
    },
  };
}

function ga4HtmlInjectPlugin(): Plugin {
  const gaId = (process.env.VITE_GA4_ID ?? "").trim();
  const isGa4 = /^G-[A-Z0-9]{6,16}$/i.test(gaId);
  const isGtm = /^GTM-[A-Z0-9]{5,12}$/i.test(gaId);
  const snippet = isGa4
    ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${gaId}"></script>\n` +
      `<script>(function(){var q=new URLSearchParams(location.search);` +
      `var r=(q.get('s')||q.get('utm_source')||'').trim();` +
      `var src=/^[a-z0-9_-]{1,32}$/i.test(r)?r.toLowerCase():'';` +
      `try{if(src)sessionStorage.setItem('ut_src',src);else src=sessionStorage.getItem('ut_src')||'';}catch(e){}` +
      `window.dataLayer=window.dataLayer||[];window.gtag=function(){dataLayer.push(arguments);};` +
      `gtag('js',new Date());var c={anonymize_ip:true};` +
      `if(src){c.ut_src=src;c.campaign_source=src;gtag('set','user_properties',{ut_src:src});}` +
      `gtag('config','${gaId}',c);})();</script>`
    : isGtm
      ? `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});` +
        `var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;` +
        `j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);` +
        `})(window,document,'script','dataLayer','${gaId}');</script>`
      : "";

  const injectIntoFile = (filePath: string) => {
    if (!snippet || !fs.existsSync(filePath)) return;
    const html = fs.readFileSync(filePath, "utf8");
    if (html.includes(gaId) || !/<\/head>/i.test(html)) return;
    fs.writeFileSync(filePath, html.replace(/<\/head>/i, `    ${snippet}\n  </head>`));
  };

  return {
    name: "chimera-ga4-html-inject",
    closeBundle() {
      if (!snippet) return;
      const distDir = path.resolve(process.cwd(), "dist");
      const targets = [
        path.join(distDir, "index.html"),
        path.join(distDir, "pet-voice-clone", "index.html"),
        path.join(distDir, "mcp-tts", "index.html"),
        path.join(distDir, "offline-rust-tts", "index.html"),
        path.join(distDir, "playable-voice", "index.html"),
      ];
      for (const file of targets) injectIntoFile(file);
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || "/",
  define: {
    __UT_DATA_VERSIONS__: JSON.stringify(computeDataVersions()),
    __UT_ASSET_VERSIONS__: JSON.stringify(computeAssetVersions()),
  },
  plugins: [react(), htmlRoutingPlugin(), routeAWeightsPlugin(), ga4HtmlInjectPlugin(), yearEnd()],
  worker: { format: "es" },
  build: {
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three")) return "three";
          if (id.includes("node_modules/react") || id.includes("node_modules/zustand")) return "vendor";
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5317,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      "/api/prosody-g384": {
        target: "http://127.0.0.1:8766",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/prosody-g384/, ""),
      },
      "/api/prosody-zh": {
        target: "http://127.0.0.1:8768",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/prosody-zh/, ""),
      },
      "/api/prosody-ja": {
        target: "http://127.0.0.1:8769",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/prosody-ja/, ""),
      },
      "/v1": {
        target: "http://127.0.0.1:8780",
        changeOrigin: true,
      },
      "/api/health": {
        target: "http://127.0.0.1:8780",
        changeOrigin: true,
        rewrite: () => "/health",
      },
      "/docs": {
        target: "http://127.0.0.1:8780",
        changeOrigin: true,
      },
      "/openapi.json": {
        target: "http://127.0.0.1:8780",
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 5318,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      "/api/prosody-g384": {
        target: "http://127.0.0.1:8766",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/prosody-g384/, ""),
      },
      "/api/prosody-zh": {
        target: "http://127.0.0.1:8768",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/prosody-zh/, ""),
      },
      "/api/prosody-ja": {
        target: "http://127.0.0.1:8769",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/prosody-ja/, ""),
      },
      "/v1": {
        target: "http://127.0.0.1:8780",
        changeOrigin: true,
      },
      "/api/health": {
        target: "http://127.0.0.1:8780",
        changeOrigin: true,
        rewrite: () => "/health",
      },
      "/docs": {
        target: "http://127.0.0.1:8780",
        changeOrigin: true,
      },
      "/openapi.json": {
        target: "http://127.0.0.1:8780",
        changeOrigin: true,
      },
    },
  },
});
