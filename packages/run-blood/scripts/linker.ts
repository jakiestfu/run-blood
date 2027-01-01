import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { commands } from "@yowasp/clang";
import { wasi } from "../src/wasi.ts";
import { flags, objectInput } from "../src/objects.ts";
import { build } from "esbuild";

const hash = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");

export async function buildLinker() {
  const root = dirname(fileURLToPath(import.meta.resolve("@yowasp/clang")));
  const chunks: Buffer[] = [];
  const offsets: Record<string, [number, number, string?]> = {};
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
  // Ship only units shared by two unrelated commands. No app-specific Wasm or separate request.
  const module = await WebAssembly.compile(gunzipSync(await readFile("dist/compiler.wasm.gz")));
  async function units(program: string): Promise<string[]> {
    return JSON.parse((await wasi({ module, source: "run\0" + program })).value);
  }
  const first = await units("namespace one\npub fn main() -> i64 { 1 }");
  const second = await units("namespace two\npub fn main() -> i64 { 2 }");
  const shared = Array.from(first.entries()).filter(([i, ir]) => ir === second[i]);
  if (!shared.length) throw Error("No common LLVM units. Check the upstream compiler.");
  const inputs = Object.fromEntries(shared.map(([i, ir]) => [i + ".ll", ir]));
  const objects = await commands.clang([...flags, "-c", ...Object.keys(inputs)], inputs, { fetchProgress() {} });
  for (const [i, ir] of shared) {
    const bytes = objects?.[i + ".o"];
    if (!(bytes instanceof Uint8Array)) throw Error("Missing bundled object " + i);
    offsets[hash(objectInput(false, i, ir).input)] = [offset, offset + bytes.length, hash(bytes)];
    chunks.push(Buffer.from(bytes));
    offset += bytes.length;
  }
  await writeFile("dist/clang.gz", gzipSync(Buffer.concat(chunks)));
  const common = {
    bundle: true, minify: true, external: ["node:*"], inject: ["src/resources.ts"],
    banner: { js: "const OFFSETS = " + JSON.stringify(offsets) + ";" },
    define: { "import.meta.url": '"https://clang.invalid/"', process: "undefined" }
  };
  await build({ ...common, entryPoints: ["src/build.ts"], format: "esm", outfile: "dist/build.js" });
  const worker = await build({
    ...common, entryPoints: ["src/linker.worker.ts"], write: false, target: "es2022", format: "iife"
  });
  return worker.outputFiles[0].text;
}
