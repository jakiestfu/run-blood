import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { build, version } from "vite";

// Install the same tarballs we publish, outside the workspace.
const root = await mkdtemp(join(tmpdir(), "run-blood-pack-"));
try {
  for (const name of ["run-blood", "vite-plugin-run-blood"]) {
    execFileSync("pnpm", ["--filter", name, "pack", "--out", join(root, name + ".tgz")], { stdio: "inherit" });
  }
  await writeFile(join(root, "package.json"), '{"private":true,"type":"module"}\n');
  execFileSync("pnpm", ["add", "--prefer-offline", "--ignore-scripts", "./run-blood.tgz", "./vite-plugin-run-blood.tgz", "vite@" + version],
    { cwd: root, stdio: "inherit" });
  for (const file of ["index.html", "main.ts", "answer.blood", "math.blood", "vite.config.ts"]) await copyFile("examples/vite/" + file, join(root, file));
  const entry = join(root, "main.ts");
  await build({ root, logLevel: "silent" });
  const archives = async () => (await readdir(join(root, "dist"), { recursive: true })).filter(f => f.endsWith(".gz"));
  assert.deepEqual(await archives(), []);
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  try {
    const page = await browser.newPage();
    await page.route("https://pack.test/**", route => route.fulfill({
      path: join(root, "dist", new URL(route.request().url()).pathname)
    }));
    await page.goto("https://pack.test/index.html");
    await page.waitForSelector(".blood-output:text('Hello from Blood!')");
    await page.waitForSelector("#answer:text('42')");
    assert.equal(await page.locator("script[data-wasi]").count(), 1);
    assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").some(r => r.name.endsWith(".gz"))), false);
    await assert.rejects(page.evaluate(() => window.RunBlood.preload()), /compiler: true/);
    await writeFile(entry, 'import "run-blood/repl";\ndocument.body.append(document.createElement("blood-repl"));\n' + await readFile(entry, "utf8"));
    const config = join(root, "vite.config.ts");
    await writeFile(config, (await readFile(config, "utf8")).replace("blood()", "blood({ compiler: true })"));
    await build({ root, logLevel: "silent" });
    assert.equal((await archives()).length, 2);
    await page.reload();
    const repl = page.locator("blood-repl");
    await repl.locator(".syntax span").first().waitFor({ state: "attached" });
    await repl.getByRole("button", { name: "Run" }).click();
    await repl.locator("#output:text('42')").waitFor();
    await page.waitForSelector(".blood-output:text('Hello from Blood!')");
    assert.equal(await page.evaluate(async () => {
      const source = "namespace demo\npub fn main() -> i64 { 42 }";
      return await window.RunBlood.check(source) && (await window.RunBlood.highlight(source)).includes("shiki");
    }), true);
  } finally { await browser.close(); }
  if (process.env.RUNNER_TEMP) {
    for (const name of ["run-blood.tgz", "vite-plugin-run-blood.tgz"]) {
      await copyFile(join(root, name), join(process.env.RUNNER_TEMP, name));
    }
  }
} finally { await rm(root, { recursive: true, force: true }); }
