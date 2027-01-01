interface WasiRequest {
  module: WebAssembly.Module;
  source: string;
  command?: boolean;
  incremental?: boolean;
}

self.onmessage = async ({ data: { module, source, command, incremental } }: MessageEvent<WasiRequest>) => {
  try {
    // Library paths come exclusively from the compiler. User files stay in the app package.
    const decoder = new TextDecoder();
    function section(name: string) {
      const [bytes] = WebAssembly.Module.customSections(module, "run-blood." + name);
      if (!bytes) throw Error("Incompatible Blood compiler. Update the loader and compiler together.");
      return decoder.decode(bytes);
    }
    const web = source.startsWith("web\0") || source.startsWith("check-web\0");
    const encoder = new TextEncoder();
    const extra = web ? section("web") : "";
    const prefix = command ? "" : section("std") + (web ? "\0" + extra : "") + "\0\0";
    let input = encoder.encode((incremental ? "+" : "") + prefix + source);
    const output = new Uint8Array(command ? 256 * 1024 : 32 * 1024 * 1024);
    let read = 0, written = 0;
    let eof = false;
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
      if (isRead && !size) eof = true;
      view.setUint32(result, size, true);
      return 0;
    }
    function reply() {
      const response = decoder.decode(output.subarray(0, written));
      if (!command && !response.startsWith("+")) throw Error(response.replace(/^!/, "") || "No compiler output.");
      if (command) postMessage({ value: response });
      else postMessage({ value: response.slice(1), compilerBytes: memory.buffer.byteLength });
    }
    const stdin = io.bind(null, true);
    // After EOF Blood writes its answer, then asks for the next request.
    // Suspend at that read so the worker can receive another message.
    function resume(...args: Parameters<typeof stdin>) {
      if (!eof) return stdin(...args);
      reply();
      return new Promise<string>(resolve => {
        self.onmessage = ({ data }) => resolve(data.source);
      }).then(next => {
        input = encoder.encode("+" + extra + "\0\0" + next);
        read = written = 0;
        eof = false;
        return stdin(...args);
      });
    }
    const wasm = WebAssembly as typeof WebAssembly & {
      Suspending: new (fn: typeof resume) => Function;
      promising: (fn: Function) => () => Promise<void>;
    };
    const exit = Symbol();
    let exitCode = 0;
    const { exports } = new WebAssembly.Instance(module, {
      // Unused native imports from Blood's disk backend. Reject any attempt to access the host.
      env: command ? {} : new Proxy({}, {
        get: (_, name) => () => { throw Error("Unsupported compiler host call " + String(name)); }
      }),
      wasi_snapshot_preview1: {
        fd_read: incremental ? new wasm.Suspending(resume) : stdin,
        fd_write: io.bind(null, false),
        proc_exit(code: number) {
          exitCode = code;
          throw exit;
        }
      }
    });
    memory = exports.memory as WebAssembly.Memory;
    const start = exports._start as () => void;
    try {
      if (incremental) await wasm.promising(start)();
      else start();
    } catch (error) { if (error !== exit) throw error; }
    if (incremental) throw Error("Blood compiler session ended unexpectedly.");
    if (exitCode) {
      const error = (command ? "Program" : "Compiler") + " exit code " + exitCode;
      postMessage({ error, details: command ? { exitCode, output: decoder.decode(output.subarray(0, written)) } : undefined });
      return;
    }
    reply();
  } catch (error) {
    postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
