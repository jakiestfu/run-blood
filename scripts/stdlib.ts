import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFile, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { withToolchain } from "../packages/run-blood/scripts/engine.ts";
import { pinned } from "../packages/run-blood/scripts/upstream.ts";
import { samples } from "../test/stdlib.ts";

const names = Object.keys(samples);
const functions = Object.values(samples).map((body, i) => `fn sample_${i}() -> str { ${body} }`).join("\n");
const collect = `let results: Vec<str> = [${names.map((_, i) => `sample_${i}()`).join(",")}];`;
const script = [
  "namespace sample",
  functions,
  "pub fn main() -> u8 { provide { std.sys.SystemStdio } {",
  collect,
  "std.sys.Stdio.write_out(std.json.encode(results)) ?? return 1u8; 0u8 } }"
].join("\n");

// Exercise real command entries separately from the display-value shorthand in run-blood.
const commands = [
  "pub fn main() {}",
  "pub fn main() -> () {}",
  "pub fn main() -> u8 { 1u8 }",
  'pub fn main() -> u8 needs { std.sys.Stdio } { std.sys.Stdio.write_out("hello") ?? return 1u8; 0u8 }',
  'pub fn main() -> u8 needs { std.sys.Stdio } { std.sys.Stdio.eprintln("failed"); 7u8 }'
].map(entry => "namespace sample\n" + entry + "\n");

// Compile the same program twice against the complete, unmodified std.
// Each result travels as a string to preserve whitespace and 64-bit integers.
const { native, wasm, expected } = await withToolchain(["std"], async (work, blood, sdk) => {
  await mkdir(join(work, "sample"));
  await copyFile("examples/wasm/package.blood", join(work, "sample/package.blood"));
  await writeFile(join(work, "workspace.blood"), 'Workspace { members: ["std", "sample"] }\n');
  const env = { ...process.env, BLOOD_TOOLCHAIN: "local", BLOOD_TOOLCHAIN_AUTO: "0",
    BLOOD_JOBS: "4", BLOOD_CACHE_DIR: join(work, "../cache") };
  const args = ["build", "sample.main", "--offline", "--dev"];
  async function runNative(source: string) {
    await writeFile(join(work, "sample/main.blood"), source);
    execFileSync(blood, [...args, "-o", "native"], { cwd: work, env, stdio: "inherit" });
    const result = spawnSync(join(work, "native"), { encoding: "utf8" });
    assert.notEqual(result.status, null, String(result.error ?? result.signal));
    return { exitCode: result.status, output: result.stdout + result.stderr };
  }
  const expected = [];
  for (const source of commands) expected.push(await runNative(source));
  const reference = await runNative(script);
  assert.equal(reference.exitCode, 0);
  const native: string[] = JSON.parse(reference.output);
  assert(Array.isArray(native));
  assert.equal(native.length, names.length);
  assert(native.every(value => typeof value === "string"));
  execFileSync(blood, [...args, "--target", "wasm32-wasip1", "--opt", "z", "-o", "sample.wasm"], {
    cwd: work, stdio: "inherit", env: { ...env, BLOOD_CC: join(sdk, "bin/clang"), BLOOD_WASM_LD: join(sdk, "bin/wasm-ld") }
  });
  return { native, expected, wasm: await readFile(join(work, "sample.wasm")) };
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
  for (const [i, source] of commands.entries()) {
    const actual = await page.evaluate(async source => {
      const { run } = await import("/dist/index.js");
      try { return { exitCode: 0, output: await run(source) }; }
      catch (error) {
        if (!(error instanceof Error && "exitCode" in error && "output" in error)) throw error;
        return { exitCode: error.exitCode, output: error.output };
      }
    }, source);
    assert.deepEqual(actual, expected[i], source);
  }
  console.log(`Browser output and exit status matched ${commands.length} native commands.`);
  const { compiled, browserBuilt } = await page.evaluate(async source => {
    const { run, runWasm } = await import("/dist/index.js");
    const module = await WebAssembly.compileStreaming(fetch("/sample.wasm"));
    const compiled: string[] = JSON.parse(await runWasm(module));
    const browserBuilt: string[] = JSON.parse(await run(source));
    return { compiled, browserBuilt };
  }, script);

  assert.equal(browserBuilt.length, native.length);
  assert(Array.isArray(compiled));
  assert.equal(compiled.length, native.length);
  const failures: string[] = [];
  const rows = names.map((name, i) => {
    const value = browserBuilt[i];
    const wasi = compiled[i] === native[i] ? "Match" : "Wrong result";
    const browser = value === native[i] ? "Match" : "Wrong result";
    if (wasi !== "Match" || browser !== "Match") {
      failures.push(`${name}: ${JSON.stringify({ native: native[i], cli: compiled[i], browser: value })}`);
    }
    return { name, wasi, browser };
  });
  const count = (key: "wasi" | "browser") => rows.filter(row => row[key] === "Match").length;
  const summary = `CLI-built Wasm matched ${count("wasi")}/${rows.length} examples. Browser-built Wasm matched ${count("browser")}/${rows.length}.`;
  const report = [
    `# Standard library coverage for Blood ${pinned.blood.version}`, "", summary, "",
    "Each row compares one [example](https://github.com/jakiestfu/run-blood/blob/main/test/stdlib.ts) with its native Blood result.",
    "The suite covers selected inputs. It does not measure the entire upstream library.",
    "", "| Symbol | CLI-built Wasm | Browser-built Wasm |", "| --- | --- | --- |",
    ...rows.map(({ name, wasi, browser }) => `| \`${name}\` | ${wasi} | ${browser} |`), ""
  ].join("\n");
  console.log(summary);
  await writeFile("dist/stdlib.md", report);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  if (failures.length) throw Error(failures.join("\n"));
  if (process.argv.includes("--update")) await writeFile("docs/stdlib.md", report);
} finally {
  await browser.close();
}
