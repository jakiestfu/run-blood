import { flags, objectInput } from "./objects.js";
import { commands } from "@yowasp/clang";
import { lookup } from "./cache.js";
import { bundled, setArchive } from "./resources.js";

type Request = { archive: Blob; ir: string; web: boolean; toolchain?: string };
type Unit = { ir: string; bytes: Uint8Array<ArrayBuffer> };
let previous: Unit[] = [];
let web: boolean | undefined;

export async function link(data: Request) {
  let errors = "";
  try {
    setArchive(data.archive);
    const units: string[] = JSON.parse(data.ir);
    if (web !== data.web) previous = [];
    web = data.web;
    const options = {
      stderr(bytes: Uint8Array | null) { if (bytes) errors += new TextDecoder().decode(bytes); }
    };
    // Overlap memory, packaged object and storage lookups with LLVM startup.
    const [objects] = await Promise.all([
      Promise.all(units.map(async (ir, i) => {
        if (previous[i]?.ir === ir) return { bytes: previous[i].bytes, save: undefined };
        if (i >= 64) return;
        const { slot, input } = objectInput(data.web, i, ir);
        const bytes = !data.web && await bundled(input);
        if (bytes) return { bytes, save: undefined };
        if (data.toolchain) return lookup(data.toolchain + input, slot);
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
    return bytes;
  } catch (error) {
    throw Error(errors.trim() || String(error));
  }
}
