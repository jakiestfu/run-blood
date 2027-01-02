import type { BloodRuntime } from "../packages/run-blood/src/index.js";
import assert from "node:assert/strict";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

// Measure the same Run button a visitor uses. Each sample gets a new storage
// partition. Playwright serves the built site locally to exclude CDN variance.
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
const samples = { source: [] as number[][], prebuilt: [] as number[][] };
try {
  for (let i = 0; i < 3; i++) {
    let compiled: Buffer;
    for (const mode of ["source", "prebuilt"] as const) {
      const page = await browser.newPage();
      const assets: string[] = [];
      await page.route("https://example.test/**", route => {
        const path = new URL(route.request().url()).pathname;
        if (/\.(wasm|gz)$/.test(path)) assets.push(path);
        return route.fulfill({ path: "dist/site" + (path === "/" ? "/index.html" : path) });
      });
      // Include the precompiled page component in boot and reload timings.
      await page.addInitScript(prebuilt => {
        window.addEventListener("load", async () => {
          await window.RunBlood.ready();
          while (!document.querySelector("#home[data-ready]")) await new Promise(requestAnimationFrame);
          const run = document.querySelector<HTMLButtonElement>("#run")!;
          const root = document.querySelector("blood-repl")!.shadowRoot!;
          const output = root.querySelector("#output")!;
          const boot = performance.now();
          // Edit the indentation to exercise the browser compiler with exactly the original Blood file.
          const panel = root.querySelector(".output")!;
          if (!prebuilt) {
            const editor = root.querySelector<HTMLTextAreaElement>("#source")!;
            editor.value = editor.value.replace(/^    /gm, "");
            editor.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
          }
          if (!run || performance.getEntriesByType("resource").some(r => r.name.endsWith(".gz"))) {
            throw Error("Expected a ready homepage with a lazy compiler");
          }
          async function time() {
            const start = performance.now();
            await new Promise<void>(resolve => {
              const observer = new MutationObserver(() => {
                if (/^(done|failed)/.test(panel.getAttribute("status") ?? "")) { observer.disconnect(); resolve(); }
              });
              observer.observe(panel, { attributes: true, attributeFilter: ["status"] });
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
      }, mode === "prebuilt");
      const timings = async () => {
        const data = await page.locator("body[data-timings]").getAttribute("data-timings", { timeout: 90000 });
        return JSON.parse(data!);
      };
      await page.goto("https://example.test/");
      const first = await timings();
      const component = assets.shift()!;
      assert.match(component, /^\/assets\/blood-[a-f0-9]+\.wasm$/);
      if (mode === "source") {
        assert.deepEqual([...assets].sort(), ["/clang.gz", "/compiler.wasm.gz"]);
        const source = await page.evaluate(async () => {
          const url = new URL(document.querySelector<HTMLAnchorElement>("#edit")!.href);
          const text = new URLSearchParams(url.hash.slice(1)).get("source")!;
          const { compile }: BloodRuntime = await import(new URL("/index.js", document.baseURI).href);
          return { text, bytes: Array.from(await compile(text)) };
        });
        assert.equal(source.text, (await readFile("apps/site/home/examples/inline.blood", "utf8")).trim());
        compiled = Buffer.from(source.bytes);
      } else {
        assert.equal(assets.length, 2);
        assert.ok(assets.every(path => path.endsWith(".wasm")));
        assert.deepEqual(await readFile("dist/site" + assets[0]), compiled!);
      }
      assets.length = 0;
      await page.reload();
      const reload = await timings();
      assert.ok(!assets.some(path => path.endsWith(".gz")), "Reload should skip the compiler");
      samples[mode].push([first.boot, first.cold, first.warm, reload.total]);
      await page.close();
    }
  }
} finally { await browser.close(); }

const rows = [
  ["Page boot", "Navigation until Run is ready"],
  ["Cold start", "First click to output"],
  ["Warm start", "Second click to output"],
  ["Reload", "Reload through first output"]
];
function median(times: number[][], index: number) {
  const ms = times.map(sample => sample[index]).sort((a, b) => a - b)[1];
  return ms >= 1000 ? (ms / 1000).toFixed(2) + " s" : ms.toFixed(1) + " ms";
}
const platform = process.platform === "darwin" ? "macOS" : process.platform;
const report = [
  "Median of three fresh sessions per mode with local assets · Chromium " + browser.version().split(".")[0] +
    " · " + platform + " " + process.arch,
  "", "| Measurement | Browser compilation | Prebuilt Wasm | Interval |", "| --- | ---: | ---: | --- |",
  ...rows.map(([name, interval], i) =>
    `| ${name} | **${median(samples.source, i)}** | **${median(samples.prebuilt, i)}** | ${interval} |`)
].join("\n");
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report + "\n");
if (process.argv.includes("--write")) {
  const readme = await readFile("README.md", "utf8");
  const block = /<!-- benchmark -->[\s\S]*?<!-- end benchmark -->/;
  assert.match(readme, block);
  await writeFile("README.md", readme.replace(block, "<!-- benchmark -->\n" + report + "\n<!-- end benchmark -->"));
}
