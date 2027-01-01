import { cpSync, createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const WEIGHTS_DIR = fileURLToPath(new URL("../weights", import.meta.url));
const WEIGHT_FILES = [
  "models.json",
  "b2_stft_analyzer.onnx",
  "c1_prosody.onnx",
  "c2_renderer.onnx",
  "mel_enroll.onnx",
] as const;

const WEIGHT_FILE_SET = new Set<string>(WEIGHT_FILES);

function routeAAssetsPlugin(): Plugin {
  const serveWeightsMiddleware = (
    req: { url?: string },
    res: {
      statusCode: number;
      setHeader(name: string, value: string | number): void;
      end(chunk?: string): void;
    },
    next: () => void,
  ) => {
    const pathname = (req.url ?? "").split("?")[0];
    const match = /^\/ut-clean\/([^/]+)$/.exec(pathname);
    if (!match || !WEIGHT_FILE_SET.has(match[1])) {
      next();
      return;
    }
    const filePath = join(WEIGHTS_DIR, match[1]);
    if (!existsSync(filePath)) {
      next();
      return;
    }
    const stat = statSync(filePath);
    res.statusCode = 200;
    res.setHeader(
      "Content-Type",
      match[1].endsWith(".json") ? "application/json; charset=utf-8" : "application/octet-stream",
    );
    res.setHeader("Content-Length", stat.size);
    createReadStream(filePath).pipe(res as unknown as NodeJS.WritableStream);
  };

  return {
    name: "route-a-assets",
    configureServer(server) {
      server.middlewares.use(serveWeightsMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveWeightsMiddleware);
    },
    writeBundle() {
      for (const path of [
        "ut_clean_wasm.wasm",
        "ut-clean",
        "fonts/archivo-latin.woff2",
        "fonts/OFL.txt",
        "models/tongue-bp3d.glb",
        "models/ATTRIBUTION.md",
        "models/manifest.json",
        "data/cmudict.txt.gz",
        "data/CMUDICT-LICENSE.txt",
      ]) {
        cpSync("public/" + path, "dist/studio/" + path, { recursive: true });
      }
      mkdirSync("dist/studio/ut-clean", { recursive: true });
      for (const file of WEIGHT_FILES) {
        const src = join(WEIGHTS_DIR, file);
        if (existsSync(src)) {
          cpSync(src, join("dist/studio/ut-clean", file));
        }
      }
      if (existsSync("dist/studio/studio.html")) {
        cpSync("dist/studio/studio.html", "dist/studio/index.html");
      }
    },
  };
}

export default defineConfig({
  base: "./",
  worker: { format: "es" },
  build: {
    copyPublicDir: false,
    target: "es2022",
    outDir: "dist/studio",
    rollupOptions: { input: "studio.html" },
  },
  plugins: [react(), routeAAssetsPlugin()],
});
