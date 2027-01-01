import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";
import { build, createServer } from "vite";
import blood from "../packages/vite/dist/index.js";

test("a Vite build tracks local libraries and emits working WASI and Web assets", async t => {
  const root = await mkdtemp("examples/vite/test-");
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "src"));
  await copyFile("examples/web/score.blood", join(root, "src/app.blood"));
  const library = join(root, "src/lib.blood");
  const render = (n: number) => writeFile(library, `namespace lib\npub fn value() -> i64 { ${n} }`);
  const pageFile = join(root, "index.html");
  const html = `<!doctype html>
    <script type="module">
      import "run-blood/auto";
      import { mount, whenMounted } from "run-blood";
      import app from "./src/app.blood";
      import source from "./src/app.blood?raw";
      await whenMounted("#app");
      if (source.includes("namespace score")) await mount("#imported", app);
    </script>
    <body>
    <div id="app"></div><div id="imported"></div><output id="result"></output>
    <script type="text/blood" data-mount="#app" src="./src/app.blood"></script>
    <script data-library type="text/blood" src="/src/lib.blood"></script>
    <script type="text/blood" data-output="#result">namespace demo
      pub fn main() -> i64 { lib.value() }</script>`;
  const bundle = () => build({ root, base: "/nested/", plugins: [blood()], configFile: false, logLevel: "silent" });
  await writeFile(pageFile, html);
  await render(42);
  await bundle();
  assert.deepEqual((await readdir(join(root, "dist/assets"))).filter(file => file.endsWith(".gz")), []);
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const requests: string[] = [];
  await page.route("https://vite.test/nested/**", route => {
    const path = new URL(route.request().url()).pathname.slice("/nested/".length);
    requests.push(path);
    return route.fulfill({ path: join(root, "dist", path) });
  });
  await page.goto("https://vite.test/nested/index.html");
  await page.waitForSelector("#result:text('42')");
  await page.locator("#imported .points").waitFor();
  await page.locator("#app").getByRole("button", { name: "+5" }).click();
  await page.waitForSelector(".points:text('Score: 15')");
  assert.equal(new Set(requests.filter(p => p.endsWith(".wasm"))).size, 2);
  assert.equal(requests.some(p => /\.(gz|blood)$/.test(p)), false);
  const before = await page.locator("[data-wasi]").getAttribute("src");
  assert.equal(await page.locator("script[data-library]").count(), 0);
  await render(43);
  await bundle();
  await page.reload();
  await page.waitForSelector("#result:text('43')");
  assert.notEqual(await page.locator("[data-wasi]").getAttribute("src"), before);
  await writeFile(library, 'namespace lib\npub fn value() -> i64 { "wrong" }');
  await assert.rejects(bundle(), /lib\.blood.*type_mismatch/s);
  await copyFile("examples/files/main.blood", join(root, "src/main.blood"));
  await writeFile(pageFile, '<script type="text/blood" src="./src/main.blood"></script>');
  await symlink("../math.blood", join(root, "src/math.blood"));
  await copyFile("examples/files/math.blood", join(root, "math.blood"));
  await assert.rejects(bundle(), /math.blood inside/);
  await writeFile(pageFile, '<script type="text/blood" src="../private.txt"></script>');
  await assert.rejects(bundle(), /local .blood file/);
  await writeFile(pageFile, '<script type="text/blood" data-mount="#app" data-library></script>');
  await assert.rejects(bundle(), /cannot be a library/);
});

test("Vite dev serves imported commands on demand under the configured base", async t => {
  const root = await mkdtemp("examples/vite/test-");
  await copyFile("examples/files/main.blood", join(root, "command.blood"));
  await copyFile("examples/files/math.blood", join(root, "math.blood"));
  await writeFile(join(root, "index.html"), `<script type="module">
    import program from "./command.blood";
    document.querySelector("a").href = program.href;
  </script><a>command</a>`);
  const server = await createServer({ root, configFile: false, base: "/nested/",
    plugins: [blood()], server: { host: "127.0.0.1", port: 0 }, logLevel: "silent" });
  t.after(async () => {
    await server.close();
    await rm(root, { recursive: true, force: true });
  });
  await server.listen();
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls!.local[0]);
  const url = await page.locator("a[href]").getAttribute("href");
  assert.match(new URL(url!).pathname, /^\/nested\/.*\.wasm$/);
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").some(r => r.name.endsWith(".wasm"))), false);
  const response = await fetch(url!);
  assert.equal(response.headers.get("Content-Type"), "application/wasm");
  const bytes = await response.arrayBuffer();
  assert.ok(WebAssembly.validate(bytes));
  await writeFile(join(root, "math.blood"), "namespace math\npub fn add(a:i64,b:i64) -> i64 { a - b }");
  assert.notDeepEqual(await (await fetch(url!)).arrayBuffer(), bytes);
});
