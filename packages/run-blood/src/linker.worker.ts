import { commands } from "@yowasp/clang";
import { setArchive } from "./resources.js";

self.onmessage = async ({ data }: MessageEvent<{ archive: Blob; ir: string; web: boolean }>) => {
  let errors = "";
  try {
    setArchive(data.archive);
    const units: string[] = JSON.parse(data.ir);
    const files = Object.fromEntries(units.map((ir, i) => [i + ".ll", ir]));
    // Blood supplies the target runtime, including the WASI startup code.
    const entry = data.web ? ["-Wl,--no-entry", "-Wl,--export=bw_call"] : ["-Wl,--export=_start"];
    await commands.clang(undefined, {}, { fetchProgress() {} });
    const output = await commands.clang([
      "-Oz", "-msimd128", "-mbulk-memory", "-Wno-override-module", "-nostdlib",
      "-Wl,--strip-all", "-Wl,-z,stack-size=1048576", ...entry, ...Object.keys(files), "-o", "main.wasm"
    ], files, {
      stderr(bytes) { if (bytes) errors += new TextDecoder().decode(bytes); }
    });
    const bytes = output?.["main.wasm"];
    if (!(bytes instanceof Uint8Array)) throw Error("Clang produced no Wasm.");
    postMessage({ value: bytes });
  } catch (error) {
    postMessage({ error: errors.trim() || String(error) });
  }
};
