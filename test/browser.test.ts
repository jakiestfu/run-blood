import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { chromium, type Browser, type Page } from "playwright";
import { build } from "vite";

let browser: Browser;
before(async () => {
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
});
after(() => browser?.close());

// Serve real build artifacts in Chromium without a listening socket or a CDN.
async function openPage(t: TestContext, path: string) {
  const page = await browser.newPage();
  t.after(() => page.close());
  page.setDefaultTimeout(15000);
  await page.route("https://example.test/**", route => {
    const file = new URL(route.request().url()).pathname.slice(1);
    if (file === "empty.html") return route.fulfill({ contentType: "text/html", body: "<!doctype html>" });
    return route.fulfill({ path: file });
  });
  await page.goto("https://example.test/" + path);
  return page;
}

async function outputs(page: Page, count: number) {
  await page.waitForFunction(n => {
    const items = document.querySelectorAll(".blood-output");
    return items.length === n && [...items].every(item => item.textContent !== "Running…");
  }, count);
  return page.locator(".blood-output").allTextContents();
}

test("ESM is inert, validates before loading, retries a failed fetch and shares compilation", async t => {
  const page = await openPage(t, "empty.html");
  let requests = 0;
  await page.route("**/compiler.wasm.gz", route => {
    if (++requests === 1) return route.fulfill({ status: 503 });
    return route.fallback();
  });
  const errors = await page.evaluate(async () => {
    const { run } = await import("/dist/index.js");
    if (window.BloodInline) throw Error("Unexpected auto-install");
    return Promise.all([null, "  ", "a\0b", "é".repeat(32769)].map(source =>
      run(source as string).catch((error: Error) => error.message)
    ));
  });
  for (const error of errors) assert.match(error, /64 KiB/);
  assert.equal(requests, 0);

  const source = "namespace math\npub fn main() -> i64 { 6 * 7 }";
  await assert.rejects(page.evaluate(async source => {
    const { run } = await import("/dist/index.js");
    return run(source);
  }, source), /HTTP 503/);
  const results = await page.evaluate(async source => {
    const { run } = await import("/dist/index.js");
    const values = await Promise.all([run(source), run(source.replace("6 * 7", "3"))]);
    await import("/dist/auto.js");
    return [window.BloodInline.run === run, ...values];
  }, source);
  assert.deepEqual(results, [true, "42", "3"]);
  assert.equal(requests, 2);
});

test("the Vite example resolves the separate compiler in a production build", async t => {
  await build({ root: "examples/vite", base: "./", logLevel: "silent" });
  const page = await openPage(t, "examples/vite/dist/index.html");
  assert.deepEqual(await outputs(page, 1), ["Hello from Blood!"]);
});

test("standalone works without a compiler request and keeps the original API", async t => {
  const page = await openPage(t, "examples/standalone/index.html");
  assert.deepEqual(await outputs(page, 1), ["Hello from Blood!"]);
  assert.equal(await page.evaluate(() => window.BloodInline.run(
    'namespace unicode\npub fn main() -> str { "café" }'
  )), "café");
  const files = await page.evaluate(() =>
    performance.getEntriesByType("resource").map(resource => resource.name)
  );
  assert.ok(!files.some(file => file.includes(".wasm")));
});

test("tags run in order, report diagnostics, and render markup as plain text", async t => {
  const page = await openPage(t, "test/fixtures/tags.html");
  const [value, error, literal] = await outputs(page, 3);
  assert.equal(value, "42");
  assert.match(error, /type_mismatch.*expected `i64`, found `str`/);
  assert.equal(await page.locator(".blood-error").count(), 1);
  assert.equal(literal, "<em>still running</em>");
  assert.equal(await page.locator(".blood-output em").count(), 0);
});

test("a public site can load a single classic script from another origin", async t => {
  const page = await browser.newPage();
  t.after(() => page.close());
  const requests: string[] = [];
  await page.route("**/*", route => {
    const url = route.request().url();
    requests.push(url);
    if (url === "https://static.example.test/blood.js") {
      return route.fulfill({ path: "dist/blood.js", contentType: "text/javascript" });
    }
    if (url === "https://app.example.test/") {
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html>
          <script defer src="https://static.example.test/blood.js"></script>
          <body>
          <script type="text/blood">
            namespace site
            pub fn main() -> i64 { 21 * 2 }
          </script>`
      });
    }
    return route.abort();
  });
  await page.goto("https://app.example.test/");
  assert.deepEqual(await outputs(page, 1), ["42"]);
  assert.deepEqual(requests, ["https://app.example.test/", "https://static.example.test/blood.js"]);
});

test("the compiled-in Blood library formats values and isolates captured output", async t => {
  const page = await openPage(t, "empty.html");
  const output = await page.evaluate(async () => {
    const { run } = await import("/dist/index.js");
    const print = (n: number) => run(`namespace demo
      pub fn main() needs { std.sys.Stdio } {
        let value: i64 = ${n}
        std.sys.Stdio.println("value $value")
      }`);
    return [await print(-42), await print(17)];
  });
  assert.deepEqual(output, ["value -42\n", "value 17\n"]);
});
