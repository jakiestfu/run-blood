import type { BloodError, BloodRuntime, RunOptions, TestReport } from "./index.js";
import type { Evaluation, Result } from "./protocol.js";

// esbuild injects the compiled worker so a page can load from any origin.
declare const WORKER_SOURCE: string;
type LoadCompiler = () => Response | Promise<Response>;

async function compile(load: LoadCompiler): Promise<WebAssembly.Module> {
  const response = await load();
  if (!response.ok) throw Error(`Could not load Blood compiler (HTTP ${response.status}).`);

  // Some servers send Content-Encoding: gzip, so fetch may have decoded it already.
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return WebAssembly.compile(bytes);
  const wasm = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return WebAssembly.compileStreaming(new Response(wasm, {
    headers: { "Content-Type": "application/wasm" }
  }));
}

// Keep the shared compiler alive when a single caller stops waiting.
async function abortable<T>(task: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return task;
  let cancel: () => void;
  const aborted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
  });
  try {
    return await Promise.race([task, aborted]);
  } finally {
    signal.removeEventListener("abort", cancel!);
  }
}

type Source = [filename: string, text: string];

// Blood spans count UTF-8 bytes, while the DOM indexes UTF-16 strings.
function diagnostic(message: string, files: Source[]): BloodError {
  const match = /^@(?:src\/)?(\d+)(?:\.blood)?:(\d+):(\d+) (.*)$/s.exec(message);
  const file = match && files[Number(match[1])];
  if (!match || !file) {
    const reason = message.replace(/src\/(\d+)\.blood/g, (path, id) => files[Number(id)]?.[0] ?? path);
    return Error(files[0][0] + ": " + reason);
  }
  const [name, text] = file;
  const bytes = new TextEncoder().encode(text);
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  const start = Number(match[2]);
  const prefix = decoder.decode(bytes.subarray(0, start));
  const line = prefix.split("\n").length;
  const before = prefix.slice(prefix.lastIndexOf("\n") + 1);
  const source = text.slice(prefix.length - before.length).split(/\r?\n/, 1)[0];
  const range = decoder.decode(bytes.subarray(start, Number(match[3])));
  const span = range.split(/\r?\n/, 1)[0];
  const column = Array.from(before).length + 1;
  const indent = before.replace(/[^\t]/gu, " ");
  const caret = "^".repeat(Math.max(1, Array.from(span).length));
  const heading = `${name}:${line}:${column}\n${match[4]}\n`;
  return Object.assign(Error(`${heading}${source}\n${indent}${caret}`), {
    location: { filename: name, line, column, start: prefix.length, end: prefix.length + range.length },
    highlight: { start: heading.length + before.length, length: span.length }
  });
}

function report(value: string): TestReport {
  const pairs: string[] = JSON.parse(value);
  const result: TestReport = { passed: 0, failed: 0, skipped: 0, tests: [] };
  for (let i = 0; i < pairs.length; i += 2) {
    const [status, ...detail] = pairs[i + 1].split(" ");
    if (status !== "pass" && status !== "fail" && status !== "skip") throw Error("Invalid test verdict.");
    result[status === "pass" ? "passed" : status === "fail" ? "failed" : "skipped"]++;
    result.tests.push({ name: pairs[i], status, detail: detail.join(" ") });
  }
  return result;
}

export function createRunner(load: LoadCompiler, loadWeb: () => Promise<typeof import("./blood-web.js")>): BloodRuntime {
  let compiled: Promise<WebAssembly.Module> | undefined;
  async function prepare(mode: "run" | "test" | "web", source: string, options: RunOptions = {}) {
    const { signal } = options;
    signal?.throwIfAborted();
    const files: Source[] = [[options.filename ?? "main.blood", source], ...Object.entries(options.libraries ?? {})];
    if (files.length > 64) throw Error("Use at most 64 Blood files.");
    const encoder = new TextEncoder();
    let size = mode.length;
    for (const [name, text] of files) {
      const length = typeof text === "string" && text.length <= 65536 ? encoder.encode(text).length : Infinity;
      if (length > 65536 || !text.trim() || text.includes("\0")) {
        throw Error(`${name}: expected nonempty Blood source of at most 64 KiB without NUL bytes.`);
      }
      size += 1 + length;
    }
    if (size > 262144) throw Error("Combined Blood input exceeds 256 KiB.");
    compiled ??= compile(load).catch(error => {
      compiled = undefined;
      throw error;
    });
    const module = await abortable(compiled, signal);
    signal?.throwIfAborted();
    const input: Evaluation = { module, source: [mode, ...files.map(([, text]) => text)].join("\0") };
    const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
    let worker: Worker;
    try {
      worker = new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    // Each worker has at most one outstanding request. Web previews keep
    // the same instance for later events and serialize them in blood-web.ts.
    let cancel: ((error: Error) => void) | undefined;
    async function send(event?: number) {
      signal?.throwIfAborted();
      let timer: number | undefined;
      try {
        return await abortable(new Promise<string>((resolve, reject) => {
          cancel = reject;
          timer = window.setTimeout(() => reject(Error("Blood timed out after 12 seconds.")), 12000);
          worker.onerror = e => reject(Error(e.message || "Worker failed to start."));
          worker.onmessage = ({ data }: MessageEvent<Result>) => {
            if ("error" in data) reject(diagnostic(data.error, files));
            else resolve(data.value);
          };
          worker.postMessage(event ?? input);
        }), signal);
      } finally {
        cancel = undefined;
        window.clearTimeout(timer);
      }
    }
    function close() {
      worker.terminate();
      cancel?.(new DOMException("Worker closed.", "AbortError"));
    }
    return { send, close };
  }
  async function execute(mode: "run" | "test", source: string, options?: RunOptions) {
    const session = await prepare(mode, source, options);
    try { return await session.send(); }
    finally { session.close(); }
  }

  return {
    run: (source, options) => execute("run", source, options),
    test: async (source, options) => report(await execute("test", source, options)),
    async mount(root, source, options = {}) {
      options.signal?.throwIfAborted();
      const web = await abortable(loadWeb(), options.signal);
      options.signal?.throwIfAborted();
      return web.mount(root, source, options, (entry, libraries) =>
        prepare("web", entry, { ...options, libraries }));
    }
  };
}
