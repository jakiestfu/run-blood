interface WasiRequest {
  module: WebAssembly.Module;
  source: string;
  command?: boolean;
}

self.onmessage = ({ data: { module, source, command } }: MessageEvent<WasiRequest>) => {
  try {
    // Library paths come exclusively from the compiler. User files stay in the app package.
    const decoder = new TextDecoder();
    function section(name: string) {
      const [bytes] = WebAssembly.Module.customSections(module, "run-blood." + name);
      if (!bytes) throw Error("Incompatible Blood compiler. Update the loader and compiler together.");
      return decoder.decode(bytes);
    }
    const web = source.startsWith("web\0") || source.startsWith("check-web\0");
    const prefix = command ? "" : section("std") + (web ? "\0" + section("web") : "") + "\0\0";
    const input = new TextEncoder().encode(prefix + source);
    const output = new Uint8Array(command ? 256 * 1024 : 32 * 1024 * 1024);
    let read = 0, written = 0;
    let memory: WebAssembly.Memory;
    function io(isRead: boolean, fd: number, vectors: number, count: number, result: number) {
      if (isRead ? fd !== 0 : fd !== 1 && fd !== 2) return 8;
      const view = new DataView(memory.buffer);
      let size = 0;
      for (let i = 0; i < count; i++, vectors += 8) {
        const start = view.getUint32(vectors, true);
        const length = view.getUint32(vectors + 4, true);
        const slice = new Uint8Array(memory.buffer, start, length);
        if (isRead) {
          const chunk = input.subarray(read, read + length);
          slice.set(chunk);
          read += chunk.length;
          size += chunk.length;
          if (chunk.length < length) break;
        } else {
          if (written + length > output.length) throw Error(command ? "Output exceeds 256 KiB." : "Compiler output exceeds 32 MiB.");
          output.set(slice, written);
          written += length;
          size += length;
        }
      }
      view.setUint32(result, size, true);
      return 0;
    }
    const exit = Symbol();
    let exitCode = 0;
    const { exports } = new WebAssembly.Instance(module, {
      // Unused native imports from Blood's disk backend. Reject any attempt to access the host.
      env: command ? {} : new Proxy({}, {
        get: (_, name) => () => { throw Error("Unsupported compiler host call " + String(name)); }
      }),
      wasi_snapshot_preview1: {
        fd_read: io.bind(null, true),
        fd_write: io.bind(null, false),
        proc_exit(code: number) {
          exitCode = code;
          throw exit;
        }
      }
    });
    memory = exports.memory as WebAssembly.Memory;
    try { (exports._start as () => void)(); }
    catch (error) { if (error !== exit) throw error; }
    const response = decoder.decode(output.subarray(0, written));
    if (exitCode) {
      const error = (command ? "Program" : "Compiler") + " exit code " + exitCode;
      postMessage({ error, details: command ? { exitCode, output: response } : undefined });
      return;
    }
    if (!command && !response.startsWith("+")) throw Error(response.replace(/^!/, "") || "No compiler output.");
    postMessage({ value: command ? response : response.slice(1) });
  } catch (error) {
    postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
