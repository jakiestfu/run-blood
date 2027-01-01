import type { CompileOptions, ExecutionOptions, RunOptions } from "./index.js";
import { isWebApp } from "./entry.js";
import { fetchSource } from "./source.js";
import { dependency, diagnostic, withImports, type Source } from "./input.js";
import { lookup } from "./cache.js";

declare const TOOLCHAIN_ID: string;
declare const WORKER_SOURCE: string;
declare const LINKER_SOURCE: string;
function reader({ baseURL, signal }: RunOptions) {
  if (!baseURL) return;
  const base = new URL(baseURL, document.baseURI);
  if (!/^https?:$/.test(base.protocol)) return;
  return (path: string) => fetchSource(new URL(path, base), path, signal);
}

const scripts = { wasi: WORKER_SOURCE, linker: LINKER_SOURCE };
type WorkerName = keyof typeof scripts;
type Asset = () => Response | Promise<Response>;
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

export function toolchain(load: Asset, loadClang: Asset, { embedded = false } = {}) {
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

  async function preload({ signal, onProgress }: ExecutionOptions = {}) {
    signal?.throwIfAborted();
    if (!embedded && !compiler) onProgress?.("downloading");
    compiler ??= unpack(load).then(async blob => {
      const module = await WebAssembly.compile(await blob.arrayBuffer());
      if (!WebAssembly.Module.customSections(module, "run-blood.prepared").length) {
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
      throw Object.assign(Error(formatted, { cause: error }), { location, highlight });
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
    const read = reader(options);
    const result = await withImports(mode, source, options, read, ({ files, input }) => schedule(async () => {
      signal?.throwIfAborted();
      const cached = cache.get(input);
      if (cached) return cached.slice();
      const disk = await abortable(lookup(TOOLCHAIN_ID + input), signal);
      if (disk?.bytes) return remember(input, disk.bytes);
      // Replay Blood’s lookup on reload, then key the next step on the freshly fetched source.
      if (read && disk?.missing) return { missing: disk.missing };
      // Both tools are needed on a miss. Start Blood first and let LLVM
      // download and decompress while Blood compiles the source.
      if (!embedded && compiler && !clang) options.onProgress?.("downloading");
      const loading = preload(options);
      if (!clang) {
        clang = unpack(loadClang);
        // Observe early failures even if Blood reports a diagnostic or is
        // cancelled. Keep this build's original promise for the link step.
        clang.catch(() => { clang = undefined; });
      }
      const linking = clang;
      const module = await loading;
      signal?.throwIfAborted();
      options.onProgress?.("compiling");
      const active = begin(web);
      const lifetime = active?.lifetime.signal;
      const job = lifetime && signal ? AbortSignal.any([lifetime, signal]) : lifetime ?? signal;
      try {
        const ir = await request(module, input, files, job, active);
        const archive = await abortable(linking, job);
        job?.throwIfAborted();
        options.onProgress?.("linking");
        const bytes = await worker<Bytes>("linker", { archive, ir, web, toolchain: disk && TOOLCHAIN_ID }, job, active);
        expectMore();
        if (active && !active.retire && ++active.builds < 32) idle = window.setTimeout(release, 5000);
        else release();
        await disk?.save?.(bytes);
        return remember(input, bytes);
      } catch (error) {
        release();
        if (read && error instanceof Error && error.cause instanceof Error) {
          const missing = dependency(error.cause.message, files);
          if (missing) {
            await disk?.save?.(missing);
            return { missing };
          }
        }
        throw error;
      }
    }, signal));
    return result.value;
  }

  async function inspect(mode: "test" | "check", source: string, options: RunOptions = {}) {
    options.signal?.throwIfAborted();
    const kind = mode === "check" && typeof source === "string" && isWebApp(source) ? "check-web" : mode;
    return withImports(kind, source, options, reader(options), ({ files, input }) => schedule(async () => {
      const module = await preload(options);
      options.signal?.throwIfAborted();
      options.onProgress?.(mode === "test" ? "testing" : "checking");
      return request(module, input, files, options.signal);
    }, options.signal));
  }
  return { compile, inspect, preload, expectMore };
}
