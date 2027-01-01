import assert from "node:assert/strict";
import { appendFile, readFile, stat } from "node:fs/promises";
import { chromium } from "playwright";

const MiB = 1024 ** 2;
const measurements: [string, number, number][] = [];
const phases: string[] = [];
for (const [asset, limit] of Object.entries({
  "index.js": 144 * 1024,
  "compiler.wasm.gz": 12 * MiB,
  "clang.gz": 23 * MiB
})) {
  measurements.push([asset + " (bytes)", (await stat("dist/" + asset)).size, limit]);
}

// Use a fresh page with local assets. Time the public compile() call, including
// loading and decompressing the toolchain on the first build.
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const page = await browser.newPage();
  await page.route("https://example.test/**", route => {
    const path = new URL(route.request().url()).pathname.slice(1);
    return route.fulfill(path ? { path } : { contentType: "text/html", body: "<!doctype html>" });
  });
  await page.goto("https://example.test/");
  const score = await readFile("examples/web/score.blood", "utf8");
  const results = await page.evaluate(async app => {
    const { compile } = await import("/dist/index.js");
    const memory: number[] = [];
    const ir: number[] = [];
    let start = 0;
    window.Worker = class extends Worker {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener("message", ({ data }) => {
          if (data.compilerBytes) {
            ir.push(performance.now() - start);
            memory.push(data.compilerBytes);
          }
        });
      }
    };
    const program = (n: number) => `namespace bench\npub fn main() -> i64 { ${n} }`;
    async function time(source: string) {
      start = performance.now();
      const bytes = await compile(source);
      const ms = performance.now() - start;
      if (!WebAssembly.validate(bytes)) throw Error("Invalid benchmark module");
      return ms;
    }
    const cold = await time(program(1));
    const cached = await time(program(1));
    // The next distinct build starts a session, then measure three real edits.
    await time(program(2));
    const edits = [];
    for (const pause of [450, 2000, 4000]) {
      await new Promise(resolve => setTimeout(resolve, pause));
      edits.push(await time(program(3 + edits.length)));
    }
    const web = await time(app);
    return { cold, cached, edits, web, memory, ir };
  }, score);
  assert.equal(results.memory.length, 6, "Expected six compiler runs and one cache hit");
  // Downloads overlap. Split elapsed time at the Blood worker's IR reply.
  for (const [label, total, ir] of [
    ["First command", results.cold, results.ir[0]],
    ["Blood Web scorekeeper", results.web, results.ir[5]]
  ] as const) {
    assert(ir > 0 && ir <= total);
    phases.push(`| ${label} | ${ir.toFixed(1)} | ${(total - ir).toFixed(1)} |`);
  }
  await page.reload();
  const restored = await page.evaluate(async () => {
    const { compile } = await import("/dist/index.js");
    const start = performance.now();
    const bytes = await compile("namespace bench\npub fn main() -> i64 { 1 }");
    if (!WebAssembly.validate(bytes) || performance.getEntriesByType("resource").some(r => r.name.endsWith(".gz"))) {
      throw Error("Reload should restore a valid binary without loading the toolchain");
    }
    return performance.now() - start;
  });
  // An edited component misses the binary cache. Blood runs again, but
  // matching LLVM objects should survive even after the old workers close.
  const edited = score.replace("= 10i64", "= 11i64");
  assert.notEqual(edited, score);
  const webEdit = await page.evaluate(async source => {
    const { compile } = await import("/dist/index.js");
    const start = performance.now();
    const bytes = await compile(source);
    if (!WebAssembly.validate(bytes)) throw Error("Invalid edited island");
    return performance.now() - start;
  }, edited);
  measurements.push(
    ["First command (ms)", results.cold, 35000],
    ["Cached command (ms)", results.cached, 250],
    ["After reload (ms)", restored, 1000],
    ["Edit after 450 ms (ms)", results.edits[0], 6000],
    ["Edit after 2 s (ms)", results.edits[1], 6000],
    ["Edit after 4 s (ms)", results.edits[2], 6000],
    ["Blood Web scorekeeper (ms)", results.web, 60000],
    ["Blood Web edit after reload (ms)", webEdit, 35000],
    ["First command compiler memory (MiB)", results.memory[0] / MiB, 384],
    ["Edit session compiler memory (MiB)", Math.max(...results.memory.slice(1, 5)) / MiB, 512],
    ["Blood Web compiler memory (MiB)", results.memory[5] / MiB, 640]
  );
} finally { await browser.close(); }

const report = ["### Browser compiler budgets", "", "| Measure | Actual | Limit |", "| --- | ---: | ---: |",
  ...measurements.map(([label, actual, limit]) => `| ${label} | ${Number(actual.toFixed(1))} | ${limit} |`), "",
  "| Build | Start to LLVM IR (ms) | IR to Wasm (ms) |", "| --- | ---: | ---: |", ...phases, ""
].join("\n");
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
for (const [label, actual, limit] of measurements) {
  assert.ok(actual <= limit, `${label} exceeded its budget (${actual} > ${limit})`);
}
