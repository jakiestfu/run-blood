import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import { webRoot } from "./engine.ts";

export async function buildWeb() {
  const license = await readFile(join(webRoot, "LICENSE"), "utf8");
  await build({
    entryPoints: ["src/blood-web.ts"], outfile: "dist/blood-web.js", bundle: true,
    inject: ["src/elements.ts"], format: "esm", target: "es2022", minify: true,
    alias: { "blood-web/core": join(webRoot, "js/blood-core.js"), "blood-web/host": join(webRoot, "js/blood-host.js") },
    plugins: [{
      name: "blood-web-broadcast",
      setup(build) {
        // Apply the proposed upstream API to the bundle only. No fuzz or in-place edits.
        build.onLoad({ filter: /blood-host\.js$/ }, ({ path }) => ({
          contents: execFileSync("patch", ["-s", "-f", "-F", "0", "-o", "-", "-r", "-",
            path, "patches/blood-web-broadcasts.patch"], { encoding: "utf8" })
        }));
      }
    }],
    banner: { js: "/*!\n" + license + "\n*/" }
  });
}
