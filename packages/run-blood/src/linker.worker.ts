import { commands } from "@yowasp/clang";
import { setArchive } from "./resources.js";

type Request = { archive: Blob; ir: string; web: boolean; incremental: boolean };
type Unit = { ir: string; bytes: Uint8Array };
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
    await commands.clang(undefined, {}, { fetchProgress() {} });

    // A worker has one target and one toolchain. Require identical IR at
    // the same position and always link in the order supplied by Blood.
    let files: Record<string, string | Uint8Array> = {};
    for (const [i, ir] of units.entries()) {
      if (previous[i]?.ir !== ir) files[i + ".ll"] = ir;
    }
    if (data.incremental) {
      const changed = Object.keys(files);
      const output = changed.length ? await commands.clang([...flags, "-c", ...changed], files, options) : {};
      files = {};
      let size = 0;
      previous = units.map((ir, i) => {
        const bytes = previous[i]?.ir === ir ? previous[i].bytes : output?.[i + ".o"];
        if (!(bytes instanceof Uint8Array)) throw Error("Clang produced no object for unit " + i);
        files[i + ".o"] = bytes;
        size += ir.length * 2 + bytes.byteLength;
        return { ir, bytes };
      });
      if (size > 32 * 1024 * 1024) previous = [];
    }
    // Blood supplies the target runtime, including the WASI startup code.
    const entry = data.web ? ["-Wl,--no-entry", "-Wl,--export=bw_call"] : ["-Wl,--export=_start"];
    const output = await commands.clang([
      ...flags, "-Wl,--strip-all", "-Wl,-z,stack-size=1048576", ...entry, ...Object.keys(files), "-o", "main.wasm"
    ], files, options);
    const bytes = output?.["main.wasm"];
    if (!(bytes instanceof Uint8Array)) throw Error("Clang produced no Wasm.");
    postMessage({ value: bytes });
  } catch (error) {
    postMessage({ error: errors.trim() || String(error) });
  }
};
