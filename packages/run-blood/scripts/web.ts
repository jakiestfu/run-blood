import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import { webRoot } from "./engine.ts";

export async function buildWeb() {
  const license = await readFile(join(webRoot, "LICENSE"), "utf8");
  await build({
    entryPoints: ["src/blood-web.ts"], outfile: "dist/blood-web.js", bundle: true,
    inject: ["src/elements.ts"], format: "esm", target: "es2022", minify: true,
    alias: { "blood-web/core": join(webRoot, "js/blood-core.js") },
    banner: { js: "/*!\n" + license + "\n*/" }
  });
}
