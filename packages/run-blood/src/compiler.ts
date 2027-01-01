import type { CompileOptions, RunOptions } from "./index.js";
import { isWebApp } from "./entry.js";
import { lookup } from "./cache.js";

declare const TOOLCHAIN_ID: string;
declare const WORKER_SOURCE: string;
declare const LINKER_SOURCE: string;
const scripts = { wasi: WORKER_SOURCE, linker: LINKER_SOURCE };
type WorkerName = keyof typeof scripts;
type Asset = () => Response | Promise<Response>;
type Mode = "run" | "web" | "test" | "check" | "check-web";
type Source = [filename: string, text: string];
type Bytes = Uint8Array<ArrayBuffer>;

async function unpack(load: Asset) {
  const response = await load();
  if (!response.ok) throw Error(`Could not load Blood toolchain (HTTP ${response.status}).`);
  // A host serving Content-Encoding: gzip already decoded the asset.
  const blob = await response.blob();
  const signature = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (signature[0] !== 31 || signature[1] !== 139) return blob;
  return new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).blob();
}

export async function abortable<T>(task: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return task;
  signal.throwIfAborted();
  let cancel: () => void;
  const aborted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
  });
  try { return await Promise.race([task, aborted]); }
  finally { signal.removeEventListener("abort", cancel!); }
}

// Only the serialized build queue can share workers. Guest executions always start fresh.
interface Session {
  web: boolean;
  workers: Map<WorkerName, Worker>;
  lifetime: AbortController;
  builds: number;
  retire?: boolean;
}

function start(script: string) {
  const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
  try { return new Worker(url); }
  finally { URL.revokeObjectURL(url); }
}

// Safari can suspend a hidden page's compiler while the page's timers advance.
// Preserve the remaining build time across visibility changes. Commands always
// have a wall-clock deadline, even if the page is hidden.
function deadline(command: boolean, reject: (error: Error) => void) {
  let remaining = command ? 12000 : 60000;
  let started: number | undefined;
  let timer: number | undefined;
  function update() {
    clearTimeout(timer);
    const now = performance.now();
    if (started !== undefined) remaining -= now - started;
    started = !command && document.hidden ? undefined : now;
    if (started !== undefined) timer = window.setTimeout(() => reject(Error("Blood timed out.")), remaining);
  }
  if (!command) document.addEventListener("visibilitychange", update);
  update();
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", update);
  };
}

async function worker<T>(name: WorkerName, data: object, signal?: AbortSignal, session?: Session) {
  signal?.throwIfAborted();
  const instance = session?.workers.get(name) ?? start(scripts[name]);
  session?.workers.set(name, instance);
  let stop: () => void;
  try {
    return await abortable(new Promise<T>((resolve, reject) => {
      stop = deadline("command" in data, reject);
      instance.onerror = e => reject(Error(e.message || "Worker failed to start."));
      instance.onmessage = ({ data }) => {
        if (session && data.compilerBytes >= 576 * 1024 * 1024) session.retire = true;
        if (data.error) reject(Object.assign(Error(data.error), data.details));
        else resolve(data.value);
      };
      instance.postMessage(data);
    }), signal);
  } finally {
    stop!();
    instance.onmessage = instance.onerror = null;
    if (!session) instance.terminate();
  }
}

export function execute(module: WebAssembly.Module, source: string, signal?: AbortSignal) {
  return worker<string>("wasi", { module, source, command: true }, signal);
}

function inputs(mode: Mode, source: string, options: RunOptions) {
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
  return { files, input: [mode, ...files.map(([, text]) => text)].join("\0") };
}

export function toolchain(load: Asset, loadClang: Asset) {
  let compiler: Promise<WebAssembly.Module> | undefined;
  let clang: Promise<Blob> | undefined;
  // A runner owns a single pinned toolchain. Cache only successful builds, never guest state.
  const cache = new Map<string, Bytes>();
  function remember(input: string, bytes: Bytes) {
    if (cache.size >= 16) cache.delete(cache.keys().next().value!);
    cache.set(input, bytes);
    return bytes.slice();
  }
  let queue = Promise.resolve();
  let session: Session | undefined;
  let idle: number | undefined;
  let recent = -Infinity;

  function release() {
    if (!session) return;
    clearTimeout(idle);
    window.removeEventListener("pagehide", release);
    session.lifetime.abort();
    for (const instance of session.workers.values()) instance.terminate();
    session = undefined;
  }

  // The scanner can see a batch before the first tag runs. Other callers
  // start a session on the second distinct build in a burst.
  function expectMore() { recent = performance.now(); }

  function begin(web: boolean) {
    if (session && session.web !== web) release();
    clearTimeout(idle);
    if (session) return session;
    if (performance.now() - recent > 30000 ||
        typeof Reflect.get(WebAssembly, "Suspending") !== "function" ||
        typeof Reflect.get(WebAssembly, "promising") !== "function") return;
    window.addEventListener("pagehide", release);
    session = { web, workers: new Map(), lifetime: new AbortController(), builds: 0 };
    return session;
  }

  async function preload(signal?: AbortSignal) {
    signal?.throwIfAborted();
    compiler ??= unpack(load).then(async blob => {
      const module = await WebAssembly.compile(await blob.arrayBuffer());
      if (!WebAssembly.Module.customSections(module, "run-blood.live").length) {
        throw Error("Incompatible Blood compiler. Deploy the loader and compiler together.");
      }
      return module;
    }).catch(error => { compiler = undefined; throw error; });
    return abortable(compiler, signal);
  }

  async function request(module: WebAssembly.Module, input: string, files: Source[], signal?: AbortSignal, active?: Session) {
    try {
      const data = active?.builds ? { source: input } : { module, source: input, incremental: !!active };
      return await worker<string>("wasi", data, signal, active);
    } catch (error) {
      if (!(error instanceof Error) || signal?.aborted) throw error;
      const { formatted, location, highlight } = diagnostic(error.message, files);
      throw Object.assign(Error(formatted), { location, highlight });
    }
  }

  // Serialize memory-intensive compiler jobs. A queued caller can still cancel immediately.
  function schedule<T>(task: () => Promise<T>, signal?: AbortSignal) {
    const result = queue.then(task);
    queue = result.then(() => {}, () => {});
    return abortable(result, signal);
  }

  async function compile(source: string, options: CompileOptions = {}) {
    const { signal } = options;
    signal?.throwIfAborted();
    const web = options.target ? options.target === "web" : typeof source === "string" && isWebApp(source);
    const mode = web ? "web" : "run";
    const { files, input } = inputs(mode, source, options);
    return schedule(async () => {
      signal?.throwIfAborted();
      const cached = cache.get(input);
      if (cached) return cached.slice();
      const disk = await abortable(lookup(TOOLCHAIN_ID + input), signal);
      if (disk?.bytes) return remember(input, disk.bytes);
      // Both tools are needed on a miss. Start Blood first and let LLVM
      // download and decompress while Blood compiles the source.
      const loading = preload(signal);
      if (!clang) {
        clang = unpack(loadClang);
        // Observe early failures even if Blood reports a diagnostic or is
        // cancelled. Keep this build's original promise for the link step.
        clang.catch(() => { clang = undefined; });
      }
      const linking = clang;
      const module = await loading;
      const active = begin(web);
      const lifetime = active?.lifetime.signal;
      const job = lifetime && signal ? AbortSignal.any([lifetime, signal]) : lifetime ?? signal;
      try {
        const ir = await request(module, input, files, job, active);
        const archive = await abortable(linking, job);
        const bytes = await worker<Bytes>("linker", { archive, ir, web, toolchain: disk && TOOLCHAIN_ID }, job, active);
        expectMore();
        if (active && !active.retire && ++active.builds < 32) idle = window.setTimeout(release, 5000);
        else release();
        await disk?.save?.(bytes);
        return remember(input, bytes);
      } catch (error) {
        release();
        throw error;
      }
    }, signal);
  }

  async function inspect(mode: "test" | "check", source: string, options: RunOptions = {}) {
    options.signal?.throwIfAborted();
    const kind = mode === "check" && typeof source === "string" && isWebApp(source) ? "check-web" : mode;
    const { files, input } = inputs(kind, source, options);
    const value = await schedule(async () => {
      const module = await preload(options.signal);
      return request(module, input, files, options.signal);
    }, options.signal);
    return { files, value };
  }
  return { compile, inspect, preload, expectMore };
}

// Blood spans count UTF-8 bytes, while the DOM indexes UTF-16 strings.
export function diagnostic(message: string, files: Source[]) {
  const match = /^@src\/(\d+)\.blood:(\d+):(\d+) (.*)$/s.exec(message);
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
