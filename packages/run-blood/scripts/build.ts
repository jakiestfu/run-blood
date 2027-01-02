import { buildLinker } from "./linker.ts";
import { createHash } from "node:crypto";
import { buildWeb } from "./web.ts";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { build, type BuildOptions } from "esbuild";
import { bloodLanguages } from "@run-blood/shiki";
import { ensureEngine, extractSource, notices } from "./engine.ts";

await ensureEngine();
await buildWeb();
const license = await readFile("LICENSE", "utf8");
const worker = await build({
  entryPoints: ["src/wasi.worker.ts"],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2022",
  write: false
});

const wasi = worker.outputFiles[0].text;
const linker = await buildLinker();
const toolchain = createHash("sha256").update(wasi).update(linker)
  .update(await readFile("dist/compiler.wasm.gz")).update(await readFile("dist/clang.gz")).digest("hex");
const options: BuildOptions = {
  minify: true,
  define: {
    WORKER_SOURCE: JSON.stringify(wasi), LINKER_SOURCE: JSON.stringify(linker),
    TOOLCHAIN_ID: JSON.stringify(toolchain), PREBUILT: "false"
  },
  bundle: true,
  banner: { js: "/*!\n" + license + "*/" },
  target: "es2022",
  loader: { ".gz": "binary", ".css": "text" }
};
await build({ ...options, entryPoints: ["src/index.ts"], format: "esm", outdir: "dist", external: ["./blood-web.js", "./highlight.js"] });
// Strip the compiler and its asset URLs before Vite inspects the automatic loader.
await build({
  ...options, entryPoints: ["src/index.ts"], format: "esm", outfile: "dist/prebuilt.js",
  external: ["./blood-web.js", "./highlight.js"],
  define: { ...options.define, PREBUILT: "true", LINKER_SOURCE: '""' }
});
for (const ext of ["js", "d.ts"]) {
  await writeFile("dist/vite." + ext, 'export { default } from "vite-plugin-run-blood";\n');
}
// Keep the auto entry on the same module cache as an explicit import of run.
await build({
  ...options, entryPoints: ["src/auto.ts", "src/repl.ts"], format: "esm", outdir: "dist",
  external: ["./index.js"]
});

await writeFile("dist/prebuilt-auto.js", (await readFile("dist/auto.js", "utf8"))
  .replace('"./index.js"', '"./prebuilt.js"'));

const grammar = "editors/textmate/blood.tmLanguage.json";
await extractSource("../../.cache/highlight", [grammar]);
const langs = bloodLanguages(JSON.parse(await readFile("../../.cache/highlight/" + grammar, "utf8")));
await build({
  ...options, entryPoints: ["src/highlight.ts"], format: "esm", outdir: "dist",
  define: { LANGUAGES: JSON.stringify(langs) }, legalComments: "inline",
  banner: { js: "/*!\n" + await readFile("node_modules/shiki/LICENSE", "utf8") + "\n*/" }
});

await copyFile("TOOLCHAIN-NOTICES.md", "dist/notices/TOOLCHAIN-NOTICES.md");
const texts = await Promise.all(notices.map(file => readFile("dist/notices/" + file, "utf8")));
texts.unshift(license, await readFile("TOOLCHAIN-NOTICES.md", "utf8"));
await build({
  ...options, entryPoints: ["src/standalone.ts"], format: "iife", outfile: "dist/blood.js",
  banner: { js: "/*!\n" + texts.join("\n").replaceAll("*/", "* /") + "\n*/" }
});
