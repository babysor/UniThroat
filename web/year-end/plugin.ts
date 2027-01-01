import type { Plugin } from "vite";
import { render } from "./render.ts";
import { songs } from "../src/year-end/songs.ts";

// Generate separate lazy chunks, so the Studio never requests a year-end song.
export function yearEnd(): Plugin {
  const prefix = "virtual:year-end/";
  return {
    name: "unithroat-year-end",
    resolveId(id) {
      if (id.startsWith(prefix)) return "\0" + id;
    },
    async load(id) {
      if (!id.startsWith("\0" + prefix)) return;
      const index = songs.findIndex(song => song.id === id.slice(1 + prefix.length));
      if (index < 0) throw new Error("Unknown year-end score " + id);
      return "export default " + JSON.stringify(await render(index));
    },
  };
}
