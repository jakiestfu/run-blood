import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { build, type BuildOptions } from "esbuild";

// Keep the playground evaluator, vendor/*.blood and notices at the same revision.
const revision = "f211a0e3c669361237699a2dadae2d82235fe3e3";
const url = `https://raw.githubusercontent.com/awesome-blood/awesome-blood/${revision}/public/playground/compiler.wasm.gz`;
const checksum = "c27c53649feeeda2982d68278820872f1945e1b8b2ac1ae93c394708fbeaf5df";
const asset = "dist/compiler.wasm.gz";

async function ensureCompiler() {
  let bytes: Uint8Array;
  let cached = true;
  try {
    bytes = await readFile(asset);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    cached = false;
    console.log("Downloading pinned Blood compiler…");
    const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw Error(`HTTP ${response.status} fetching ${url}`);
    bytes = new Uint8Array(await response.arrayBuffer());
  }
  if (createHash("sha256").update(bytes).digest("hex") !== checksum) {
    throw Error(`Blood compiler checksum mismatch. Check ${cached ? asset : url} before rebuilding.`);
  }
  if (!cached) await writeFile(asset, bytes);
}

await mkdir("dist/notices", { recursive: true });
await ensureCompiler();
const notices = ["LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt"];
for (const file of notices) await copyFile("vendor/" + file, "dist/notices/" + file);

const license = await readFile("LICENSE", "utf8");
const worker = await build({
  entryPoints: ["src/evaluator.worker.ts"],
  bundle: true,
  format: "iife",
  target: "es2022",
  write: false
});

const options: BuildOptions = {
  define: { WORKER_SOURCE: JSON.stringify(worker.outputFiles[0].text) },
  bundle: true,
  banner: { js: "/*!\n" + license + "*/" },
  target: "es2022",
  loader: { ".blood": "text", ".gz": "binary" }
};
await build({ ...options, entryPoints: ["src/index.ts"], format: "esm", outdir: "dist" });
// Keep the auto entry on the same module cache as an explicit import of run.
await build({
  ...options, entryPoints: ["src/auto.ts"], format: "esm", outdir: "dist",
  external: ["./index.js"]
});

const texts = await Promise.all(notices.map(file => readFile("vendor/" + file, "utf8")));
texts.unshift(license);
await build({
  ...options, entryPoints: ["src/standalone.ts"], format: "iife", outfile: "dist/blood.js",
  banner: { js: "/*!\n" + texts.join("\n").replaceAll("*/", "* /") + "\n*/" }
});
