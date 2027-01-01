import type { BloodRuntime } from "../packages/run-blood/src/index.js";
import assert from "node:assert/strict";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

// Measure the same Run button a visitor uses. Each sample gets a new storage
// partition. Playwright serves the built site locally to exclude CDN variance.
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
const samples: number[][] = [];
try {
  for (let i = 0; i < 3; i++) {
    const page = await browser.newPage();
    const assets: string[] = [];
    await page.route("https://example.test/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (/\.(wasm|gz)$/.test(path)) assets.push(path);
      return route.fulfill({ path: "dist/site" + (path === "/" ? "/index.html" : path) });
    });
    // Start automatically at load so reload timing excludes automation latency.
    await page.addInitScript(() => {
      if (location.pathname !== "/") return;
      window.addEventListener("load", async () => {
        const run = document.querySelector<HTMLButtonElement>("#run")!;
        const output = document.querySelector("#output")!;
        const boot = performance.now();
        if (!run.onclick || performance.getEntriesByType("resource").some(r => r.name.endsWith(".gz"))) {
          throw Error("Expected a ready homepage with a lazy compiler");
        }
        async function time() {
          const start = performance.now();
          await new Promise<void>(resolve => {
            const observer = new MutationObserver(() => {
              if (!run.disabled) { observer.disconnect(); resolve(); }
            });
            observer.observe(run, { attributes: true, attributeFilter: ["disabled"] });
            run.click();
          });
          if (output.textContent !== "42") throw Error("Unexpected result: " + output.textContent);
          return performance.now() - start;
        }
        const cold = await time();
        const total = performance.now();
        const warm = await time();
        document.body.dataset.timings = JSON.stringify({ boot, cold, total, warm });
      });
    });
    const timings = async () => {
      const data = await page.locator("body[data-timings]").getAttribute("data-timings", { timeout: 90000 });
      return JSON.parse(data!);
    };
    await page.goto("https://example.test/");
    const first = await timings();
    assert.ok(assets.some(path => path.endsWith(".wasm")), "Homepage must execute a prebuilt command");
    await page.reload();
    const reload = await timings();
    assert.ok(!assets.some(path => path.endsWith(".gz")), "Homepage must skip the toolchain");
    // Measure a real source build separately, using exactly the code shown on the page.
    await page.goto("https://example.test/index.html");
    const source = await page.evaluate(async () => {
      const code = new DOMParser().parseFromString(document.querySelector("[data-snippet]")!.textContent, "text/html");
      const text = code.querySelector("script")!.text.trim().replace(/^  /gm, "");
      const start = performance.now();
      const { run, compile }: BloodRuntime = await import(new URL("/index.js", document.baseURI).href);
      if (await run(text) !== "42") throw Error("Incorrect source result");
      const ms = performance.now() - start;
      return { ms, text, bytes: Array.from(await compile(text)) };
    });
    assert.deepEqual(Buffer.from(source.bytes), await readFile("dist/site" + assets[0]));
    assert.equal(source.text, (await readFile("site/inline.blood", "utf8")).trim());
    assert.deepEqual(assets.filter(path => path.endsWith(".gz")).sort(), ["/clang.gz", "/compiler.wasm.gz"]);
    samples.push([first.boot, first.cold, first.warm, reload.total, source.ms]);
    await page.close();
  }
} finally { await browser.close(); }

const rows = [
  ["Page boot", "Navigation to page load with Run ready"],
  ["Prebuilt cold start", "First click on Run through output, including Wasm loading"],
  ["Warm start", "Second click through output"],
  ["Reload", "Page reload through first output"],
  ["Source cold start", "First run of the same source with an empty compiler cache"]
];
const platform = process.platform === "darwin" ? "macOS" : process.platform;
const report = [
  "Three fresh browser sessions with local assets · Chromium " + browser.version().split(".")[0] +
    " · " + platform + " " + process.arch,
  "", "| Browser benchmark | Median | Measured interval |", "| --- | ---: | --- |",
  ...rows.map(([name, interval], i) => {
    const ms = samples.map(sample => sample[i]).sort((a, b) => a - b)[1];
    const value = ms >= 1000 ? (ms / 1000).toFixed(2) + " s" : ms.toFixed(1) + " ms";
    return `| ${name} | **${value}** | ${interval} |`;
  })
].join("\n");
console.table(samples.map(sample => Object.fromEntries(rows.map(([name], i) => [name + " (ms)", sample[i].toFixed(1)]))));
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report + "\n");
if (process.argv.includes("--write")) {
  const readme = await readFile("README.md", "utf8");
  const block = /<!-- benchmark -->[\s\S]*?<!-- end benchmark -->/;
  assert.match(readme, block);
  await writeFile("README.md", readme.replace(block, "<!-- benchmark -->\n" + report + "\n<!-- end benchmark -->"));
}
