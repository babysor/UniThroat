import { inPlugin } from "./audio/pluginBridge.ts";
import { initAnalytics } from "./ui/analytics.ts";

if (!inPlugin) initAnalytics();

// Keep the instant performance independent of the Studio's 3D renderer and model downloads.
const root = document.getElementById("root")!;
const params = new URLSearchParams(location.search);
const standalone = params.get("studio") !== "1" && !params.has("show") && !inPlugin;
const modeParam = params.get("mode");
const gala = standalone && (modeParam === "party" || modeParam === "year-end");
const pet = standalone && modeParam === "cat";

async function start() {
  if (pet) {
    await import("./pet/play.ts");
  } else if (gala) {
    document.documentElement.lang = "zh-CN";
    document.body.style.background = "#8a141c";
    await import("./year-end/stage.ts");
  } else {
    root.replaceChildren((document.getElementById("studio-loading") as HTMLTemplateElement).content);
    await import("./studio.tsx");
  }
}

start().catch(() => {
  const retry = document.createElement("a");
  retry.style.cssText = "display:block;text-align:center;padding:20vh 1em;color:#ffd45b";
  retry.href = location.href;
  retry.textContent = (gala || pet) ? "舞台加载失败，点此重试" : "Studio could not load. Try again";
  root.replaceChildren(retry);
});
