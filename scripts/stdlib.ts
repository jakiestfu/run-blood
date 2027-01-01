import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFile, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { withToolchain } from "../packages/run-blood/scripts/engine.ts";
import { pinned } from "../packages/run-blood/scripts/upstream.ts";
import { samples } from "../test/stdlib.ts";

const names = Object.keys(samples);
const bodies = Object.values(samples);
// Only the expected lookup failure is allowed. A trap or a wrong value
// on one of these examples is still a regression.
const missing = new Map([
  ["text.find", "find"], ["Vec.sort", "sort"], ["json.decode", "std.json.decode"],
  ["Map.insert", "Map"], ["Set.insert", "Set"]
]);

// Compile the same program twice against the complete, unmodified std.
// Each result travels as a string to preserve whitespace and 64-bit integers.
const { native, wasm } = await withToolchain(["std"], async (work, blood, sdk) => {
  await mkdir(join(work, "sample"));
  await copyFile("examples/wasm/package.blood", join(work, "sample/package.blood"));
  await writeFile(join(work, "workspace.blood"), 'Workspace { members: ["std", "sample"] }\n');
  await writeFile(join(work, "sample/main.blood"), [
    "namespace sample",
    ...bodies.map((body, i) => `fn sample_${i}() -> str { ${body} }`),
    "pub fn main() -> u8 { provide { std.sys.SystemStdio } {",
    `let results: Vec<str> = [${bodies.map((_, i) => `sample_${i}()`).join(",")}];`,
    "std.sys.Stdio.write_out(std.json.encode(results)) ?? return 1u8; 0u8 } }"
  ].join("\n"));
  const env = { ...process.env, BLOOD_TOOLCHAIN: "local", BLOOD_TOOLCHAIN_AUTO: "0",
    BLOOD_JOBS: "4", BLOOD_CACHE_DIR: join(work, "../cache") };
  const args = ["build", "sample.main", "--offline", "--dev"];
  execFileSync(blood, [...args, "-o", "native"], { cwd: work, env, stdio: "inherit" });
  const native: string[] = JSON.parse(execFileSync(join(work, "native"), { encoding: "utf8" }));
  assert(Array.isArray(native));
  assert.equal(native.length, names.length);
  assert(native.every(value => typeof value === "string"));
  execFileSync(blood, [...args, "--target", "wasm32-wasip1", "--opt", "z", "-o", "sample.wasm"], {
    cwd: work, stdio: "inherit", env: { ...env, BLOOD_CC: join(sdk, "bin/clang"), BLOOD_WASM_LD: join(sdk, "bin/wasm-ld") }
  });
  return { native, wasm: await readFile(join(work, "sample.wasm")) };
});

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const page = await browser.newPage();
  await page.route("https://example.test/**", route => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (!path) return route.fulfill({ contentType: "text/html", body: "<!doctype html>" });
    if (path === "sample.wasm") return route.fulfill({ contentType: "application/wasm", body: wasm });
    return route.fulfill({ path });
  });
  await page.goto("https://example.test/");
  const { compiled, evaluated } = await page.evaluate(async bodies => {
    const { run, runWasm } = await import("/dist/index.js");
    const module = await WebAssembly.compileStreaming(fetch("/sample.wasm"));
    const compiled: string[] = JSON.parse(await runWasm(module));
    const evaluated = [];
    for (const body of bodies) {
      try {
        evaluated.push({ value: await run(`namespace sample\npub fn main() -> str { ${body} }`) });
      } catch (error) {
        evaluated.push({ error: (error as Error).message });
      }
    }
    return { compiled, evaluated };
  }, bodies);

  assert(Array.isArray(compiled));
  assert.equal(compiled.length, native.length);
  const failures: string[] = [];
  const rows = names.map((name, i) => {
    const { value, error } = evaluated[i];
    const wasi = compiled[i] === native[i] ? "Match" : "Wrong result";
    const vm = value === native[i] ? "Match" : !error ? "Wrong result"
      : /rejected (unbound_name|dot_call)\b/.test(error) ? "Missing"
      : error.includes("Unavailable in the browser:") ? "Missing runtime" : "Error";
    const gap = missing.get(name);
    const expected = gap ? vm === "Missing" && error?.includes(gap) : vm === "Match";
    if (wasi !== "Match" || !expected) {
      failures.push(`${name}: ${JSON.stringify({ native: native[i], wasi: compiled[i], value, error })}`);
    }
    return { name, wasi, vm };
  });
  const count = (key: "wasi" | "vm") => rows.filter(row => row[key] === "Match").length;
  const summary = `Browser WASI matched ${count("wasi")}/${rows.length} examples. The source evaluator matched ${count("vm")}/${rows.length}.`;
  const report = [
    `# Standard library coverage for Blood ${pinned.blood.version}`, "", summary, "",
    "Each row compares one [example](https://github.com/jakiestfu/run-blood/blob/main/test/stdlib.ts) with its native Blood result.",
    "A match covers the tested input only. Missing means the evaluator could not resolve the name or method.",
    "", "| Symbol | Browser WASI | Source evaluator |", "| --- | --- | --- |",
    ...rows.map(({ name, wasi, vm }) => `| \`${name}\` | ${wasi} | ${vm} |`), ""
  ].join("\n");
  console.log(summary);
  await writeFile("dist/stdlib.md", report);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  if (failures.length) throw Error(failures.join("\n"));
  if (process.argv.includes("--update")) await writeFile("docs/stdlib.md", report);
} finally {
  await browser.close();
}
