import { buildWeb } from "./web.ts";
import { readFile } from "node:fs/promises";
import { build, type BuildOptions } from "esbuild";
import { ensureEngine, notices } from "./engine.ts";

await ensureEngine();
await buildWeb();
const license = await readFile("LICENSE", "utf8");
const worker = await build({
  entryPoints: ["src/evaluator.worker.ts"],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2022",
  write: false
});

const options: BuildOptions = {
  minify: true,
  define: { WORKER_SOURCE: JSON.stringify(worker.outputFiles[0].text) },
  bundle: true,
  banner: { js: "/*!\n" + license + "*/" },
  target: "es2022",
  loader: { ".gz": "binary" }
};
await build({ ...options, entryPoints: ["src/index.ts"], format: "esm", outdir: "dist", external: ["./blood-web.js"] });
// Keep the auto entry on the same module cache as an explicit import of run.
await build({
  ...options, entryPoints: ["src/auto.ts"], format: "esm", outdir: "dist",
  external: ["./index.js"]
});

const texts = await Promise.all(notices.map(file => readFile("dist/notices/" + file, "utf8")));
texts.unshift(license);
await build({
  ...options, entryPoints: ["src/standalone.ts"], format: "iife", outfile: "dist/blood.js",
  banner: { js: "/*!\n" + texts.join("\n").replaceAll("*/", "* /") + "\n*/" }
});
