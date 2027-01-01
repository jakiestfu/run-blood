import { createRunner } from "./runtime.js";
import { toolchain } from "./compiler.js";

export type BloodFormatter = (source: string) => string | Promise<string>;

export type BloodPhase = "downloading" | "compiling" | "linking" | "running" | "testing" | "checking";

export interface ExecutionOptions {
  /** Cancel just this invocation, including its wait for the shared compiler. */
  signal?: AbortSignal;
  /** Called when a stage starts. Cached programs skip compiler stages. */
  onProgress?: (phase: BloodPhase) => void;
}

export interface RunOptions extends ExecutionOptions {
  /** Display name for diagnostics. Defaults to main.blood. */
  filename?: string;
  /** Resolve missing namespaces beside this URL. File and script entry points set it automatically. */
  baseURL?: string | URL;
  /** Additional Blood files keyed by display name. */
  libraries?: Record<string, string>;
}

export interface CompileOptions extends RunOptions {
  /** Overrides automatic detection of a conventional Blood Web app. */
  target?: "wasi" | "web";
}

export interface BloodError extends Error {
  /** Nonzero WASI exit status and combined output written before exit. */
  exitCode?: number;
  output?: string;
  /** UTF-16 offsets into the original file, suitable for setSelectionRange. */
  location?: { filename: string; line: number; column: number; start: number; end: number };
}

export interface BloodDiagnostic {
  severity: "error";
  message: string;
  location?: BloodError["location"];
}

export interface TestResult {
  name: string;
  status: "pass" | "fail" | "skip";
  detail: string;
}

export interface TestReport {
  passed: number;
  failed: number;
  skipped: number;
  tests: TestResult[];
}

export interface BloodIsland {
  /** Send JSON to a Blood Web subscription named js:<topic>. */
  send(topic: string, data: unknown): void;
  /** Listen for JSON broadcasts named js:<topic>. Returns an unsubscribe function. */
  on<T = unknown>(topic: string, listener: (data: T) => void): () => void;
  unmount(): void;
}

export interface MountOptions extends RunOptions {
  /** Defer fetching, compiling and mounting until the container intersects the viewport. */
  load?: "visible";
  /** Override the app name reported by rb_name or inferred from the Wasm filename. */
  name?: string;
  /** Preload optional Blood Web features before mounting a compiled island. */
  features?: readonly ("net" | "host" | "motion")[];
  /** Blood Web wire bytes, or a JSON object for islands exporting rb_props. */
  props?: Uint8Array | Record<string, unknown>;
  /** Wasm call errors after mount() resolves. */
  onError?: (error: Error) => void;
}

export interface BloodProject {
  /** Editable sources. Each operation snapshots the current files and entry. */
  readonly files: Map<string, string>;
  entry: string;
  run(options?: ExecutionOptions): Promise<string>;
  runJSON(options?: ExecutionOptions): Promise<unknown>;
  test(options?: ExecutionOptions): Promise<TestReport>;
  check(options?: ExecutionOptions): Promise<boolean>;
  diagnostics(options?: ExecutionOptions): Promise<BloodDiagnostic[]>;
  mount(root: string | HTMLElement, options?: Omit<MountOptions, "filename" | "libraries">): Promise<BloodIsland>;
}

export interface BloodRuntime {
  /** Wait for the initial document scan. Deferred mounts run independently. */
  ready(): Promise<void>;
  /** Wait for a current or future mount on an existing container. */
  whenMounted(root: string | HTMLElement, options?: { signal?: AbortSignal }): Promise<BloodIsland>;
  /** Process new text/blood scripts once, in tree order. */
  scan(root?: ParentNode): Promise<void>;
  /** Pass the source through a caller-supplied formatter. */
  format(source: string, formatter: BloodFormatter): Promise<string>;
  /** Return Shiki HTML. The highlighter loads on first use. */
  highlight(source: string, language?: "blood" | "html"): Promise<string>;
  /** Run a trusted, precompiled Blood WASI command with text input. */
  runWasm(module: WebAssembly.Module | URL, options?: ExecutionOptions & { stdin?: string }): Promise<string>;
  /** Send JSON to a WASI command on stdin and parse its JSON output. */
  runWasmJSON(module: WebAssembly.Module | URL, input: unknown, options?: ExecutionOptions): Promise<unknown>;
  /** Parse a program's JSON output with the browser's JSON.parse. */
  runJSON(source: string, options?: RunOptions): Promise<unknown>;
  /** Load and compile the shared Blood compiler without starting a worker. */
  preload(options?: ExecutionOptions): Promise<void>;
  /** Type-check all supplied Blood files without executing them. */
  check(source: string, options?: RunOptions): Promise<boolean>;
  /** Return compiler errors with optional source locations, without running the program. */
  diagnostics(source: string, options?: RunOptions): Promise<BloodDiagnostic[]>;
  /** Fetch Blood source relative to the document and run it. */
  runFile(url: string | URL, options?: RunOptions): Promise<string>;
  /** Copy named sources into an editable project. Defaults to main.blood or the first file. */
  createProject(files?: Record<string, string>, entry?: string): BloodProject;
  /** Mount Blood source text, a .blood URL or a trusted precompiled .wasm URL. */
  mount(root: string | HTMLElement, source: string | URL, options?: MountOptions): Promise<BloodIsland>;
  /** Compile a WASI command or Blood Web island. Nearby builds reuse compiler work where supported. */
  compile(source: string, options?: CompileOptions): Promise<Uint8Array<ArrayBuffer>>;
  /** Run a program in an isolated browser worker. Rejects on diagnostics. */
  run(source: string, options?: RunOptions): Promise<string>;
  /** Run the entry file's unit tests. Assertion failures are returned in the report. */
  test(source: string, options?: RunOptions): Promise<TestReport>;
}

declare const PREBUILT: boolean;
async function unavailable(): Promise<never> {
  throw Error("Browser compilation is disabled. Use blood({ compiler: true }) in your Vite config.");
}
const compiler = PREBUILT ? {
  compile: unavailable, inspect: unavailable, preload: unavailable, expectMore() {}
} : toolchain(
  () => fetch(new URL("./compiler.wasm.gz", import.meta.url)),
  () => fetch(new URL("./clang.gz", import.meta.url))
);

export const { compile, run, test, mount, check, diagnostics, runFile, preload, createProject, ready, whenMounted, scan, format, highlight, runJSON, runWasm, runWasmJSON }: BloodRuntime = createRunner(
  compiler,
  () => import("./blood-web.js"),
  () => import("./highlight.js")
);
