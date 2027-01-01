import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { CompileOptions } from "./index.js";
import { isWebApp } from "./entry.js";
import { diagnostic, inputs } from "./input.js";
import { link } from "./link.js";
import { wasi } from "./wasi.js";

async function assets() {
  const load = async (name: string) => gunzipSync(await readFile(join(import.meta.dirname, name)));
  const module = await WebAssembly.compile(await load("compiler.wasm.gz"));
  return { module, archive: new Blob([await load("clang.gz")]) };
}

let tools: ReturnType<typeof assets> | undefined;
let queue = Promise.resolve();

/** Compile with the same pinned compiler and linker as the browser, without running the app. */
export function precompile(source: string, options: Omit<CompileOptions, "signal" | "onProgress"> = {}) {
  const target = options.target ?? (isWebApp(source) ? "web" : "wasi");
  const { files, input } = inputs(target === "web" ? "web" : "run", source, options);
  const job = queue.then(async () => {
    const { module, archive } = await (tools ??= assets());
    const { value: ir } = await wasi({ module, source: input }).catch(error => {
      throw Error(diagnostic(error.message, files).formatted, { cause: error });
    });
    const bytes = await link({ archive, ir, web: target === "web" });
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
    return { bytes, target, fileName: `blood-${hash}.wasm` };
  });
  queue = job.then(() => {}, () => {});
  return job;
}
