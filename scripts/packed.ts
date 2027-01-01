import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { build } from "vite";

// Resolve the published files, without workspace symlinks or network access.
const root = await mkdtemp(join(tmpdir(), "run-blood-pack-"));
try {
  execFileSync("pnpm", ["--filter", "run-blood", "pack", "--out", join(root, "runtime.tgz")], { stdio: "inherit" });
  await writeFile(join(root, "package.json"), '{"private":true,"type":"module"}\n');
  execFileSync("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "./runtime.tgz"],
    { cwd: root, stdio: "inherit" });
  for (const file of ["index.html", "main.ts"]) await copyFile("examples/vite/" + file, join(root, file));
  await build({ root, logLevel: "silent" });
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  try {
    const page = await browser.newPage();
    await page.route("https://pack.test/**", route => route.fulfill({
      path: join(root, "dist", new URL(route.request().url()).pathname)
    }));
    await page.goto("https://pack.test/index.html");
    await page.waitForSelector(".blood-output:text('Hello from Blood!')");
    assert.equal(await page.evaluate(async () => {
      const source = "namespace demo\npub fn main() -> i64 { 42 }";
      return await window.RunBlood.check(source) && (await window.RunBlood.highlight(source)).includes("shiki");
    }), true);
  } finally { await browser.close(); }
} finally { await rm(root, { recursive: true, force: true }); }
