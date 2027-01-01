import assert from "node:assert/strict";
import { appendFile, readFile, stat } from "node:fs/promises";
import { chromium } from "playwright";

const MiB = 1024 ** 2;
const measurements: [string, number, number][] = [];
for (const [asset, limit] of Object.entries({
  "index.js": 144 * 1024,
  "compiler.wasm.gz": 12 * MiB,
  "clang.gz": 28 * MiB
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
  const results = await page.evaluate(async app => {
    const { compile } = await import("/dist/index.js");
    const memory: number[] = [];
    window.Worker = class extends Worker {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener("message", ({ data }) => {
          if (data.compilerBytes) memory.push(data.compilerBytes);
        });
      }
    };
    const program = (n: number) => `namespace bench\npub fn main() -> i64 { ${n} }`;
    async function time(source: string) {
      const start = performance.now();
      const bytes = await compile(source);
      const ms = performance.now() - start;
      if (!WebAssembly.validate(bytes)) throw Error("Invalid benchmark module");
      return ms;
    }
    const cold = await time(program(1));
    const cached = await time(program(1));
    // The next distinct build starts a session, then measure three real edits.
    await time(program(2));
    const edits = [await time(program(3)), await time(program(4)), await time(program(5))];
    const web = await time(app);
    return { cold, cached, edit: edits.sort((a, b) => a - b)[1], web, memory };
  }, await readFile("examples/web/score.blood", "utf8"));
  assert.equal(results.memory.length, 6, "Expected six compiler runs and one cache hit");
  measurements.push(
    ["First command (ms)", results.cold, 35000],
    ["Cached command (ms)", results.cached, 250],
    ["Median edit (ms)", results.edit, 6000],
    ["Blood Web scorekeeper (ms)", results.web, 60000],
    ["First command compiler memory (MiB)", results.memory[0] / MiB, 384],
    ["Edit session compiler memory (MiB)", Math.max(...results.memory.slice(1, 5)) / MiB, 512],
    ["Blood Web compiler memory (MiB)", results.memory[5] / MiB, 640]
  );
} finally { await browser.close(); }

const report = ["### Browser compiler budgets", "", "| Measure | Actual | Limit |", "| --- | ---: | ---: |",
  ...measurements.map(([label, actual, limit]) => `| ${label} | ${Number(actual.toFixed(1))} | ${limit} |`), ""
].join("\n");
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
for (const [label, actual, limit] of measurements) {
  assert.ok(actual <= limit, `${label} exceeded its budget (${actual} > ${limit})`);
}
