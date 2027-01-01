import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

export async function buildLinker() {
  const root = dirname(fileURLToPath(import.meta.resolve("@yowasp/clang")));
  const chunks: Buffer[] = [];
  const offsets: Record<string, number[]> = {};
  let offset = 0;
  for (const file of (await readdir(root)).sort()) {
    if (!/\.(wasm|tar)$/.test(file)) continue;
    // YoWASP mounts /usr even for LLVM IR. Blood supplies its runtime and
    // links with -nostdlib, so an empty tar replaces the unused C/C++ sysroot.
    const blob = file === "llvm-resources.tar" ? Buffer.alloc(1024) : await readFile(join(root, file));
    chunks.push(blob);
    offsets["/" + file] = [offset, offset + blob.length];
    offset += blob.length;
  }
  await writeFile("dist/clang.gz", gzipSync(Buffer.concat(chunks)));
  const worker = await build({
    entryPoints: ["src/linker.worker.ts"], bundle: true, write: false, minify: true,
    target: "es2022", format: "iife", external: ["node:*"], inject: ["src/resources.ts"],
    banner: { js: "const OFFSETS = " + JSON.stringify(offsets) + ";" },
    define: { "import.meta.url": '"https://clang.invalid/"', process: "undefined" }
  });
  return worker.outputFiles[0].text;
}
