import type { Evaluation, Result } from "./protocol.js";

function reply(result: Result) {
  postMessage(result);
}
self.onmessage = ({ data: { module, source, command } }: MessageEvent<Evaluation>) => {
  try {
    const encoder = new TextEncoder();
    let input = encoder.encode(source);
    const output = new Uint8Array(256 * 1024);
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
          if (written + length > output.length) throw Error("Output exceeds 256 KiB.");
          output.set(slice, written);
          written += length;
          size += length;
        }
      }
      view.setUint32(result, size, true);
      return 0;
    }
    const exit = Symbol();
    const { exports } = new WebAssembly.Instance(module, {
      env: { close: () => -1, fchmod: () => -1 },
      wasi_snapshot_preview1: {
        fd_read: io.bind(null, true),
        fd_write: io.bind(null, false),
        proc_exit(code: number) {
          if (code) throw Error((command ? "Program" : "Compiler") + " exit code " + code);
          throw exit;
        }
      }
    });
    memory = exports.memory as WebAssembly.Memory;
    const decoder = new TextDecoder();
    let handle = "";
    function execute() {
      read = written = 0;
      try {
        if (handle) {
          // Re-enter the evaluator without repeating WASI startup.
          const code = (exports.main as (argc: number, argv: number) => number)(0, 0);
          if (code) throw Error("Compiler exit code " + code);
        } else {
          (exports._start as () => void)();
        }
      } catch (e) { if (e !== exit) throw e; }
      const response = decoder.decode(output.subarray(0, written));
      if (command) return reply({ value: response });
      if (!response.startsWith("+")) throw Error(response.replace(/^!/, "") || "No compiler output.");
      if (!source.startsWith("web\0")) return reply({ value: response.slice(1) });
      const frame = /^\+(\d+):(.*)$/s.exec(response);
      if (!frame) throw Error("Invalid Blood Web response.");
      handle = frame[1];
      reply({ value: frame[2] });
    }
    self.onmessage = ({ data }: MessageEvent<number>) => {
      try {
        if (!handle || !Number.isSafeInteger(data) || data < 0) throw Error("Invalid Blood Web event.");
        input = encoder.encode(["event", handle, data].join("\0"));
        execute();
      } catch (error) {
        reply({ error: error instanceof Error ? error.message : String(error) });
      }
    };
    execute();
  } catch (error) {
    reply({ error: error instanceof Error ? error.message : String(error) });
  }
};
