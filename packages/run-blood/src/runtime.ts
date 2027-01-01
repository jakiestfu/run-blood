import type { BloodDiagnostic, BloodProject, BloodRuntime, MountOptions, RunOptions, TestReport } from "./index.js";
import type { Evaluation, Result } from "./protocol.js";
import { createScanner } from "./inline.js";
import { fetchSource } from "./source.js";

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
function diagnostic(message: string, files: Source[]) {
  const match = /^@(?:src\/)?(\d+)(?:\.blood)?:(\d+):(\d+) (.*)$/s.exec(message);
  const file = match && files[Number(match[1])];
  if (!match || !file) {
    const reason = message.replace(/src\/(\d+)\.blood/g, (path, id) => files[Number(id)]?.[0] ?? path);
    return { message: reason, formatted: files[0][0] + ": " + reason };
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
  return {
    message: match[4],
    formatted: `${heading}${source}\n${indent}${caret}`,
    location: { filename: name, line, column, start: prefix.length, end: prefix.length + range.length },
    highlight: { start: heading.length + before.length, length: span.length }
  };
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

export function createRunner(
  load: LoadCompiler,
  loadWeb: () => Promise<typeof import("./blood-web.js")>,
  loadHighlight: () => Promise<typeof import("./highlight.js")>
): BloodRuntime {
  let compiled: Promise<WebAssembly.Module> | undefined;
  async function compiler(signal?: AbortSignal) {
    signal?.throwIfAborted();
    compiled ??= compile(load).catch(error => {
      compiled = undefined;
      throw error;
    });
    return abortable(compiled, signal);
  }
  async function prepare(mode: "run" | "test" | "web" | "check", source: string, options: RunOptions = {}) {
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
    const module = await compiler(signal);
    signal?.throwIfAborted();
    // Older evaluators interpret unknown modes as a request to execute main.
    if (mode === "check" && !WebAssembly.Module.customSections(module, "run-blood.check").length) {
      throw Error("This evaluator does not support checking. Update compiler.wasm.gz alongside the loader.");
    }
    const input: Evaluation = { module, source: [mode, ...files.map(([, text]) => text)].join("\0") };
    return openWorker(input, files, signal);
  }

  function openWorker(input: Evaluation, files: Source[], signal?: AbortSignal) {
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
            if ("error" in data) {
              if (input.command) return reject(Error(data.error));
              const { formatted, location, highlight } = diagnostic(data.error, files);
              reject(Object.assign(Error(formatted), { location, highlight }));
            } else resolve(data.value);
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
    return { send, close, files };
  }
  async function execute(mode: "run" | "test" | "check", source: string, options?: RunOptions) {
    const session = await prepare(mode, source, options);
    try { return { value: await session.send(), files: session.files }; }
    finally { session.close(); }
  }

  const runtime: BloodRuntime = {
    scan: root => scan(root),
    async format(source, formatter) {
      if (typeof formatter !== "function") throw TypeError("Provide a Blood formatter function.");
      const output = await formatter(source);
      if (typeof output !== "string") throw TypeError("Expected the formatter to return Blood source.");
      return output;
    },
    async highlight(source, language) { return (await loadHighlight()).highlight(source, language); },
    async runWasm(module, { stdin = "", signal } = {}) {
      signal?.throwIfAborted();
      if (new TextEncoder().encode(stdin).length > 262144) throw Error("Input exceeds 256 KiB.");
      const session = openWorker({ module, source: stdin, command: true }, [], signal);
      try { return await session.send(); }
      finally { session.close(); }
    },
    async runWasmJSON(module, input, options) {
      options?.signal?.throwIfAborted();
      const stdin = JSON.stringify(input);
      if (stdin === undefined) throw TypeError("Expected JSON input.");
      return JSON.parse(await runtime.runWasm(module, { stdin, signal: options?.signal }));
    },
    async runJSON(source, options) { return JSON.parse(await runtime.run(source, options)); },
    async preload({ signal } = {}) { await compiler(signal); },
    run: async (source, options) => (await execute("run", source, options)).value,
    test: async (source, options) => report((await execute("test", source, options)).value),
    async diagnostics(source, options) {
      const { value, files } = await execute("check", source, options);
      const issues: string[] = JSON.parse(value);
      return issues.map((issue): BloodDiagnostic => {
        const { message, location } = diagnostic(issue, files);
        return { severity: "error", message, location };
      });
    },
    check: async (source, options) => (await runtime.diagnostics(source, options)).length === 0,
    async runFile(url, options = {}) {
      if (!String(url).trim()) throw Error("Expected a Blood source URL.");
      const target = new URL(url, document.baseURI);
      const filename = options.filename ?? String(url);
      const source = await fetchSource(target, filename, options.signal);
      return runtime.run(source, { ...options, filename });
    },
    createProject(initial = {}, entry) {
      const files = new Map(Object.entries(initial));
      function snapshot(options?: Omit<MountOptions, "filename" | "libraries">): [string, MountOptions] {
        const filename = project.entry;
        const source = files.get(filename);
        if (source === undefined) throw Error(`Missing entry file: ${filename}`);
        const libraries = Object.fromEntries(files);
        delete libraries[filename];
        return [source, { ...options, filename, libraries }];
      }
      const project: BloodProject = {
        files,
        entry: entry ?? (files.has("main.blood") ? "main.blood" : files.keys().next().value ?? "main.blood"),
        async run(options) { return runtime.run(...snapshot(options)); },
        async runJSON(options) { return runtime.runJSON(...snapshot(options)); },
        async test(options) { return runtime.test(...snapshot(options)); },
        async check(options) { return runtime.check(...snapshot(options)); },
        async diagnostics(options) { return runtime.diagnostics(...snapshot(options)); },
        async mount(root, options) { return runtime.mount(root, ...snapshot(options)); }
      };
      return project;
    },
    async mount(root, source, options = {}) {
      options.signal?.throwIfAborted();
      const web = await abortable(loadWeb(), options.signal);
      options.signal?.throwIfAborted();
      return web.mount(root, source, options, (entry, libraries) =>
        prepare("web", entry, { ...options, libraries }));
    }
  };
  const scan = createScanner(runtime);
  return runtime;
}
