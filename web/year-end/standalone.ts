/** From web/: bun run year-end/standalone.ts [path.html] [cat] */
import { build } from "vite";
import { readFileSync, writeFileSync } from "node:fs";
import { yearEnd } from "./plugin.ts";
const pet = process.argv[3] === "cat";
const result = await build({
  configFile: false,
  publicDir: false,
  plugins: [yearEnd()],
  build: {
    write: false,
    target: "es2022",
    lib: { entry: pet ? "src/pet/play.ts" : "src/year-end/stage.ts", formats: ["iife"], name: "YearEnd" },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const bundle = Array.isArray(result) ? result[0] : result;
if (!("output" in bundle)) throw new Error("Cannot export in watch mode");
const files = bundle.output;
if (files.length !== 1 || files[0].type !== "chunk") throw new Error("Expected a single offline script");
const license = readFileSync("../LICENSE", "utf8");
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#8a141c">
<title>${pet ? "你听得出是它吗？" : "2026 牛马年会"} · UniThroat</title></head><body>
<!-- ${license} -->
<div id="root"></div><script>${files[0].code.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
writeFileSync(process.argv[2] ?? "2026.html", html);
