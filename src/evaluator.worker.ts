// Blood Inline · community demo, adapted from Awesome Blood's playground (CC0).
// https://github.com/awesome-blood/awesome-blood/tree/f211a0e3c669361237699a2dadae2d82235fe3e3/src/playground
import type { Evaluation, Result } from "./protocol.js";

function reply(result: Result) {
  postMessage(result);
}
self.onmessage = ({ data: { module, source, library } }: MessageEvent<Evaluation>) => {
  try {
    const encoder = new TextEncoder();
    const input = encoder.encode([source, ...library].join("\0"));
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
          if (code) throw Error("Compiler exit code " + code);
          throw exit;
        }
      }
    });
    memory = exports.memory as WebAssembly.Memory;
    try { (exports._start as () => void)(); } catch (e) { if (e !== exit) throw e; }
    const decoder = new TextDecoder();
    const response = decoder.decode(output.subarray(0, written));
    if (response.startsWith("+")) return reply({ value: response.slice(1) });
    const diagnostic = /^@(\d+) (.*)$/s.exec(response);
    if (diagnostic) {
      const lines = decoder.decode(input.subarray(0, Number(diagnostic[1]))).split("\n");
      throw Error("main.blood:" + lines.length + ":" + (lines[lines.length - 1].length + 1) + "\n" + diagnostic[2]);
    }
    throw Error(response.replace(/^!/, "") || "No compiler output.");
  } catch (error) {
    reply({ error: error instanceof Error ? error.message : String(error) });
  }
};
