import type { BloodDiagnostic, BloodProject, BloodRuntime, MountOptions, TestReport } from "./index.js";
import { registerApp } from "./component.js";
import { createMounts } from "./mounts.js";
import { execute, type toolchain } from "./compiler.js";
import { diagnostic } from "./input.js";
import { createScanner } from "./inline.js";
import { fetchSource } from "./source.js";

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
  compiler: ReturnType<typeof toolchain>,
  loadWeb: () => Promise<typeof import("./blood-web.js")>,
  loadHighlight: () => Promise<typeof import("./highlight.js")>
): BloodRuntime {
  let initial: Promise<void> | undefined;
  async function ready() {
    registerApp(runtime, mounts.failed);
    if (document.readyState === "loading") {
      await new Promise(resolve => document.addEventListener("DOMContentLoaded", resolve, { once: true }));
    }
    await scan();
  }
  const mounts = createMounts(loadWeb, compiler.compile);
  const runtime: BloodRuntime = {
    ...mounts.api,
    ready: () => initial ??= ready(),
    compile: compiler.compile,
    scan: root => scan(root),
    async format(source, formatter) {
      if (typeof formatter !== "function") throw TypeError("Provide a Blood formatter function.");
      const output = await formatter(source);
      if (typeof output !== "string") throw TypeError("Expected the formatter to return Blood source.");
      return output;
    },
    async highlight(source, language) { return (await loadHighlight()).highlight(source, language); },
    async runWasm(module, { stdin = "", signal, onProgress } = {}) {
      signal?.throwIfAborted();
      if (new TextEncoder().encode(stdin).length > 262144) throw Error("Input exceeds 256 KiB.");
      if (module instanceof URL) {
        const response = await fetch(module, { signal });
        if (!response.ok) throw Error(`Could not fetch ${module} (HTTP ${response.status}).`);
        module = await WebAssembly.compile(await response.arrayBuffer());
      }
      signal?.throwIfAborted();
      onProgress?.("running");
      return execute(module, stdin, signal);
    },
    async runWasmJSON(module, input, options) {
      options?.signal?.throwIfAborted();
      const stdin = JSON.stringify(input);
      if (stdin === undefined) throw TypeError("Expected JSON input.");
      return JSON.parse(await runtime.runWasm(module, { ...options, stdin }));
    },
    async runJSON(source, options) { return JSON.parse(await runtime.run(source, options)); },
    async preload(options) { await compiler.preload(options); },
    async run(source, options) {
      const bytes = await compiler.compile(source, { ...options, target: "wasi" });
      return runtime.runWasm(await WebAssembly.compile(bytes), options);
    },
    test: async (source, options) => report((await compiler.inspect("test", source, options)).value),
    async diagnostics(source, options) {
      const { value, files } = await compiler.inspect("check", source, options);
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
      return runtime.run(source, { baseURL: target, ...options, filename });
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
    }
  };
  const scan = createScanner(runtime, compiler.expectMore, mounts.failed);
  return runtime;
}
