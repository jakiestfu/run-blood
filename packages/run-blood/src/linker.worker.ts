import { commands } from "@yowasp/clang";
import { lookup } from "./cache.js";
import { setArchive } from "./resources.js";

type Request = { archive: Blob; ir: string; web: boolean; toolchain?: string };
type Unit = { ir: string; bytes: Uint8Array<ArrayBuffer> };
let previous: Unit[] = [];

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  let errors = "";
  try {
    setArchive(data.archive);
    const units: string[] = JSON.parse(data.ir);
    const flags = ["-Oz", "-msimd128", "-mbulk-memory", "-Wno-override-module", "-nostdlib"];
    const options = {
      stderr(bytes: Uint8Array | null) { if (bytes) errors += new TextDecoder().decode(bytes); }
    };
    // Look up changed units while YoWASP initializes. Every worker has one
    // target. Across workers we also require the exact toolchain and index.
    const [objects] = await Promise.all([
      Promise.all(units.map((ir, i) => {
        if (previous[i]?.ir === ir) return { bytes: previous[i].bytes, save: undefined };
        if (!data.toolchain || i >= 64) return;
        const slot = (data.web ? "web/" : "wasi/") + i;
        return lookup(data.toolchain + slot + "\0" + ir, slot);
      })),
      commands.clang(undefined, {}, { fetchProgress() {} })
    ]);
    const changed: Record<string, string> = {};
    for (const [i, ir] of units.entries()) {
      if (!objects[i]?.bytes) changed[i + ".ll"] = ir;
    }
    const names = Object.keys(changed);
    const output = names.length ? await commands.clang([...flags, "-c", ...names], changed, options) : {};
    const files: Record<string, Uint8Array> = {};
    let size = 0;
    previous = units.map((ir, i) => {
      const bytes = objects[i]?.bytes ?? output?.[i + ".o"];
      if (!(bytes instanceof Uint8Array)) throw Error("Clang produced no object for unit " + i);
      files[i + ".o"] = bytes;
      size += ir.length * 2 + bytes.byteLength;
      return { ir, bytes: objects[i]?.bytes ?? bytes.slice() };
    });
    // Blood supplies the target runtime, including the WASI startup code.
    const entry = data.web ? ["-Wl,--no-entry", "-Wl,--export=bw_call"] : ["-Wl,--export=_start"];
    const linked = await commands.clang([
      ...flags, "-Wl,--strip-all", "-Wl,-z,stack-size=1048576", ...entry, ...Object.keys(files), "-o", "main.wasm"
    ], files, options);
    const bytes = linked?.["main.wasm"];
    if (!(bytes instanceof Uint8Array)) throw Error("Clang produced no Wasm.");
    await Promise.all(objects.map((object, i) => object?.save?.(previous[i].bytes)));
    if (size > 32 * 1024 * 1024) previous = [];
    postMessage({ value: bytes });
  } catch (error) {
    postMessage({ error: errors.trim() || String(error) });
  }
};
