import { createRunner } from "./runtime.js";

export interface RunOptions {
  /** Display name for diagnostics. Defaults to main.blood. */
  filename?: string;
  /** Additional Blood files keyed by display name. */
  libraries?: Record<string, string>;
  /** Cancel just this invocation, including its wait for the shared compiler. */
  signal?: AbortSignal;
}

export interface BloodError extends Error {
  /** UTF-16 offsets into the original file, suitable for setSelectionRange. */
  location?: { filename: string; line: number; column: number; start: number; end: number };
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
  unmount(): void;
}

export interface MountOptions extends RunOptions {
  /** Island name for a compiled module. Defaults to the file stem. */
  name?: string;
  /** Errors in a later UI event, after mount() has resolved. */
  onError?: (error: Error) => void;
}

export interface BloodRuntime {
  /** Preview Blood Web source or mount a trusted precompiled .wasm URL. */
  mount(root: HTMLElement, source: string | URL, options?: MountOptions): Promise<BloodIsland>;
  /** Run a program in an isolated browser worker. Rejects on diagnostics. */
  run(source: string, options?: RunOptions): Promise<string>;
  /** Run the entry file's unit tests. Assertion failures are returned in the report. */
  test(source: string, options?: RunOptions): Promise<TestReport>;
}

export const { run, test, mount }: BloodRuntime = createRunner(
  () => fetch(new URL("./compiler.wasm.gz", import.meta.url)),
  () => import("./blood-web.js")
);
