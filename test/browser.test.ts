import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
  // Multiple programs on a page share a serial compiler queue.
  page.setDefaultTimeout(90000);
  await page.route("https://example.test/**", route => {
    const file = new URL(route.request().url()).pathname.slice(1);
    if (file === "empty.html") return route.fulfill({ contentType: "text/html", body: "<!doctype html>" });
    return route.fulfill({ path: file.endsWith("/") ? file + "index.html" : file });
  });
  // Exercise the copyable CDN examples against this checkout without network access.
  await page.route("https://unpkg.com/run-blood@latest/dist/**", route => route.fulfill({
    path: "dist/" + new URL(route.request().url()).pathname.split("/").pop(),
    headers: { "access-control-allow-origin": "*" }
  }));
  await page.goto("https://example.test/" + path);
  if (path.startsWith("dist/site/")) {
    await page.evaluate(() => window.RunBlood.ready());
    await page.locator("[data-bw-hydrated]").first().waitFor({ state: "attached", timeout: 5000 });
  }
  return page;
}

async function outputs(page: Page, count: number) {
  await page.waitForFunction(n => document.querySelectorAll(".blood-output").length === n, count);
  // Wait behind the automatic scan, independent of the progress label.
  await page.evaluate(() => window.RunBlood?.scan());
  return page.locator(".blood-output").allTextContents();
}

test("homepage compiles on demand, links to the same source and can run prebuilt Wasm", async t => {
  const page = await openPage(t, "dist/site/index.html");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  assert.equal(await page.isChecked("#prebuilt"), false);
  const examples = [
    ["Inline", "42", "6 * 7"],
    ["External file", "Hello from main.blood", "Hello from main.blood"],
    ["Blood Web", "Score: 10", "example=score"]
  ];
  for (const [name, result, source] of examples) {
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await page.textContent("#output"), "");
    const hash = new URL(await page.locator("#edit").evaluate((a: HTMLAnchorElement) => a.href)).hash;
    assert.ok((new URLSearchParams(hash.slice(1)).get("source") ?? hash).includes(source));
    await page.click("#copy");
    await page.waitForSelector("#copy:text('Copied')");
    const html = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(html.includes("https://unpkg.com/run-blood@latest/dist/auto.js"));
    assert.equal(html.match(/text\/blood/g)?.length, 1);
    if (name === "Inline") {
      assert.equal(await page.evaluate(() => performance.getEntriesByType("resource")
        .some(r => r.name.endsWith(".gz"))), false);
    }
    await page.click("#run");
    await page.waitForSelector("#run:enabled");
    assert.ok((await page.textContent("#output"))!.includes(result));
  }
  await page.getByRole("button", { name: "+5" }).click();
  assert.equal(await page.textContent(".points"), "Score: 15");
  await page.getByRole("tab", { name: "score.blood" }).click();
  assert.equal(await page.textContent(".points"), "Score: 15");
  await page.getByRole("button", { name: "Inline" }).click();
  assert.equal(await page.locator(".points").count(), 0);
  const assets = () => page.evaluate(() => performance.getEntriesByType("resource")
    .map(r => new URL(r.name).pathname).filter(path => /\.(gz|wasm)$/.test(path)));
  const [component, ...compiler] = await assets();
  assert.match(component, /^\/dist\/site\/assets\/blood-[a-f0-9]+\.wasm$/);
  assert.deepEqual(compiler.sort(), ["/dist/site/clang.gz", "/dist/site/compiler.wasm.gz"]);
  await page.check("#prebuilt");
  for (const [tab, text] of examples) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    await page.click("#run");
    await page.waitForSelector("#run:enabled");
    assert.ok((await page.textContent("#output"))!.includes(text));
  }
  assert.equal((await assets()).filter(path => path.endsWith(".wasm") && path !== component).length, 3);
  await page.uncheck("#prebuilt");
  assert.equal(await page.locator(".points").count(), 0);
});

test("homepage file tabs show real editable source and copy only the active file", async t => {
  const page = await openPage(t, "dist/site/index.html");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const source = page.locator("#source");
  const initial = await source.inputValue();
  assert.ok(initial.includes('  <script type="text/blood">\n    namespace math\n    pub fn main() -> i64 { 6 * 7 }\n  </script>\n</body>'));
  await page.locator("#syntax span").first().waitFor({ state: "attached" });
  await page.check("#prebuilt");
  await source.fill(initial.replace("6 * 7", "6 * 9"));
  assert.equal(await page.isChecked("#prebuilt"), false);
  assert.equal(await page.isDisabled("#prebuilt"), true);
  await source.press("Control+Enter");
  await page.waitForSelector("#output:text('54')");
  await page.click("#restore");
  assert.equal(await source.inputValue(), initial);
  assert.equal(await page.isDisabled("#prebuilt"), false);
  const url = page.url();
  for (const [example, name, file] of [
    ["External file", "main.blood", "apps/site/main.blood"],
    ["Blood Web", "score.blood", "examples/web/score.blood"]
  ]) {
    await page.getByRole("button", { name: example, exact: true }).click();
    assert.ok((await source.inputValue()).includes("/" + name));
    const html = page.getByRole("tab", { name: "index.html" });
    await html.press("ArrowRight");
    const tab = page.getByRole("tab", { name });
    assert.equal(await tab.getAttribute("aria-selected"), "true");
    assert.equal(page.url(), url);
    const text = (await readFile(file, "utf8")).trimEnd();
    assert.equal(await source.inputValue(), text);
    await page.click("#copy");
    await page.waitForSelector("#copy:text('Copied')");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), text);
    const edited = name === "score.blood" ? text.replace("10i64", "21i64") : text.replace("Hello", "Edited");
    await source.fill(edited);
    await page.click("#run");
    await page.waitForSelector("#run:enabled");
    assert.match((await page.textContent("#output"))!, name === "score.blood" ? /Score: 21/ : /Edited from main/);
    await html.click();
    assert.ok((await source.inputValue()).includes('src="./' + name + '"'));
    await tab.click();
    assert.equal(await source.inputValue(), edited);
    const link = new URL(await page.locator("#edit").evaluate((a: HTMLAnchorElement) => a.href));
    assert.equal(new URLSearchParams(link.hash.slice(1)).get("source"), edited);
    await page.click("#restore");
    assert.equal(await source.inputValue(), text);
  }
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test("docs search mounts precompiled Blood Web on demand and preserves REPL edits", async t => {
  for (const path of ["", "docs/", "repl/#file=main.blood&source=hello"]) {
    const page = await openPage(t, "dist/site/" + path);
    const downloads = () => page.evaluate(() => performance.getEntriesByType("resource")
      .map(r => new URL(r.name).pathname).filter(p => /\.(wasm|gz)$/.test(p)));
    const [component] = await downloads();
    assert.match(component, /^\/dist\/site\/assets\/blood-[a-f0-9]+\.wasm$/);
    assert.deepEqual(await downloads(), [component]);
    await page.click("#find-docs");
    const input = page.locator("#docs-search input");
    const results = page.locator("#docs-search a");
    await input.fill("no matching search");
    await page.waitForSelector("#docs-search p");
    await input.fill("  RunWasmJSON  ");
    await results.first().waitFor();
    assert.deepEqual(await results.allTextContents(), ["Run a precompiled command"]);
    assert.equal(await results.first().getAttribute("href"), "https://example.test/dist/site/docs/#run-a-precompiled-command");
    assert.match((await downloads()).slice(1).join(","), /^\/dist\/site\/assets\/blood-[a-f0-9]+\.wasm$/);
    if (path.startsWith("repl")) {
      assert.equal(await results.first().getAttribute("target"), "_blank");
      await input.press("Escape");
      await input.waitFor({ state: "detached" });
      assert.equal(await page.inputValue("textarea"), "hello");
    } else {
      await input.press("Enter");
      await page.waitForURL("**/docs/#run-a-precompiled-command");
      await page.waitForSelector("#run-a-precompiled-command");
    }
  }
});

test("the Blood Web editor manages project tabs and file dialogs without compiling shared source", async t => {
  const page = await openPage(t, "dist/site/repl/#file=demo.blood&source=hello");
  await page.click("#add");
  await page.fill("#value", "lib");
  await page.click("#editor dialog [type=submit]");
  await page.fill("#source", "library");
  await page.click("#filename");
  assert.equal(await page.inputValue("#value"), "lib.blood");
  await page.fill("#value", "math");
  await page.check("#entry");
  await page.click("#editor dialog [type=submit]");
  assert.equal(await page.textContent("#tabs [data-entry]"), "math.blood");
  await page.getByRole("button", { name: "demo.blood" }).click();
  assert.equal(await page.inputValue("#source"), "hello");
  await page.click("#filename");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.locator("#editor dialog").waitFor({ state: "hidden" });
  assert.equal(await page.isChecked("#live"), false);
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource")
    .some(r => r.name.endsWith(".gz"))), false);
});

test("highlighted guide code preserves every MDX example for copying and execution", async t => {
  const page = await openPage(t, "dist/site/docs/index.html");
  const guide = await readFile("apps/site/docs/guide.mdx", "utf8");
  const examples = [...guide.matchAll(/```\w+\n([\s\S]*?\n)```/g)].map(match => match[1]);
  assert.deepEqual(await page.locator("article pre code").allTextContents(), examples);
  for (const lang of ["html", "blood"]) {
    const keyword = page.locator("code.language-" + lang + " span").filter({ hasText: /^fn$/ });
    assert.ok(await keyword.count());
  }
});

test("ESM is inert, validates before loading, retries a failed fetch and shares compilation", async t => {
  const page = await openPage(t, "empty.html");
  let requests = 0;
  await page.route("**/compiler.wasm.gz", route => {
    if (++requests === 1) return route.fulfill({ status: 503 });
    return route.fallback();
  });
  const errors = await page.evaluate(async () => {
    const { run } = await import("/dist/index.js");
    if (window.RunBlood) throw Error("Unexpected auto-install");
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
    const phases: string[][] = [[], [], []];
    const track = (i: number) => ({ onProgress: (phase: string) => phases[i].push(phase) });
    const values = await Promise.all([run(source, track(0)), run(source.replace("6 * 7", "3"), track(1))]);
    await run(source, track(2));
    await import("/dist/auto.js");
    return [window.RunBlood.run === run, ...values, ...phases];
  }, source);
  assert.deepEqual(results, [true, "42", "3",
    ["downloading", "compiling", "linking", "running"], ["compiling", "linking", "running"], ["running"]
  ]);
  assert.equal(requests, 2);
});

test("Vite compiles the example ahead of time and runs it without the toolchain", async t => {
  await build({ root: "examples/vite", base: "./", logLevel: "silent" });
  const page = await openPage(t, "examples/vite/dist/index.html");
  await page.waitForSelector(".blood-output:text('Hello from Blood!')");
  assert.deepEqual(await outputs(page, 1), ["Hello from Blood!"]);
  await page.waitForSelector("#answer:text('42')");
  const command = page.locator("script[data-wasi]");
  assert.equal(await command.textContent(), "");
  assert.match((await command.getAttribute("src"))!, /blood-[a-f0-9]+\.wasm$/);
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").some(r => r.name.endsWith(".gz"))), false);
});

test("standalone embeds the compiler and exposes RunBlood", async t => {
  const page = await openPage(t, "examples/standalone/index.html");
  assert.deepEqual(await outputs(page, 1), ["Hello from Blood!"]);
  assert.equal(await page.evaluate(() => window.RunBlood.run(
    'namespace unicode\npub fn main() -> str { "café" }'
  )), "café");
  assert.equal(await page.evaluate(async () => {
    await window.RunBlood.preload();
    const project = window.RunBlood.createProject({ "a.blood": "namespace a\npub fn value() -> i64 { 42 }" });
    return typeof window.RunBlood.runFile === "function" && await project.check();
  }), true);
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
        let _ = try std.sys.Stdio.write_out("value $value\\n")
      }`);
    return [await print(-42), await print(17)];
  });
  assert.deepEqual(output, ["value -42\n", "value 17\n"]);
});

test("programs and tests resolve local namespaces from script tags", async t => {
  const page = await openPage(t, "examples/files/index.html");
  assert.deepEqual(await outputs(page, 2), ["42", "PASS  checks.addition\n\n1 passed, 0 failed, 0 skipped"]);
  assert.equal(await page.locator(".blood-tests").count(), 1);
  await page.route("**/main.blood", route => route.fulfill({ status: 404 }));
  await page.reload();
  const [error, tests] = await outputs(page, 2);
  assert.match(error, /main\.blood.*HTTP 404/);
  assert.match(tests, /1 passed/);
  await page.route("**/math.blood", route => route.fulfill({ status: 503 }));
  await page.reload();
  const failures = await outputs(page, 2);
  assert.match(failures[0], /main\.blood.*HTTP 404/);
  assert.match(failures[1], /math\.blood.*HTTP 503/);
});

test("only file-backed sources resolve nested namespaces, including edits and checks", async t => {
  const page = await openPage(t, "empty.html");
  const requests: string[] = [];
  let answer = 42;
  await page.route("**/app/**", route => {
    const file = new URL(route.request().url()).pathname;
    requests.push(file);
    const files: Record<string, string> = {
      "/app/main.blood": "namespace app\n// café\npub fn main() -> i64 { tools.math.answer() }",
      "/app/tools/math.blood": "namespace tools.math\npub fn answer() -> i64 { values.answer() }",
      "/app/values.blood": `namespace values\npub fn answer() -> i64 { ${answer} }`
    };
    return route.fulfill({ body: files[file] ?? "namespace wrong" });
  });
  const run = () => page.evaluate(async () => (await import("/dist/index.js")).runFile("./app/main.blood"));
  assert.equal(await run(), "42");
  assert.deepEqual(requests, ["/app/main.blood", "/app/tools/math.blood", "/app/values.blood"]);
  await page.reload();
  const downloads: string[] = [];
  page.on("request", request => { if (request.url().endsWith(".gz")) downloads.push(request.url()); });
  assert.equal(await run(), "42");
  assert.deepEqual(downloads, []);
  answer = 43;
  assert.equal(await run(), "43");
  const checks = await page.evaluate(async () => {
    const { check } = await import("/dist/index.js");
    const source = "namespace app\npub fn main() -> i64 { tools.math.answer() }";
    return [await check(source), await check(source, { baseURL: "./app/" })];
  });
  assert.deepEqual(checks, [false, true]);
  await assert.rejects(page.evaluate(async () => (await import("/dist/index.js")).run(
    "namespace app\npub fn main() -> i64 { unknown.value() }", { baseURL: "./app/" }
  )), /unknown.blood must declare namespace unknown/);
});

test("diagnostics name the library, count Unicode and highlight the exact source range safely", async t => {
  const page = await openPage(t, "examples/files/index.html");
  await page.route("**/math.blood", route => route.fulfill({ body: `namespace math
// café
pub fn add(a: i64, b: i64) -> i64 {
    "é<em>"
}` }));
  await page.reload();
  const [error] = await outputs(page, 2);
  assert.match(error, /^\.\/math\.blood:4:5\n.*type_mismatch.*\n    "é<em>"\n    \^{7}$/);
  assert.equal(await page.locator("mark").first().textContent(), '"é<em>"');
  assert.equal(await page.locator("em").count(), 0);
  const parse = await page.evaluate(() =>
    window.RunBlood.run("namespace app\npub fn main() -> i64 { 1", { filename: "app.blood" })
      .catch((error: Error) => error.message));
  assert.match(parse, /^app\.blood:2:22\n.*unclosed_delimiter/);
});

test("ESM supports shared namespaces, independent test verdicts and library helpers", async t => {
  const page = await openPage(t, "empty.html");
  const { report, empty, value, strings } = await page.evaluate(async () => {
    const { run, test } = await import("/dist/index.js");
    const libraries = { "helpers.blood": "namespace demo\npub fn double(x: i64) -> i64 { x * 2 }" };
    const report = await test(`namespace demo
      test "addition" { assert double(2) == 4 }
      test "bad result" { assert false }
      test "after failure" { assert std.f64.sqrt(9.0) == 3.0 }
      test "time" {
        assert std.time.millis(1000).ns == std.time.seconds(1).ns
        assert std.time.is_leap(2000) && !std.time.is_leap(1900)
      }
      test "text" {
        let word = "  café  ".trim()
        assert word.starts_with("ca") && word.ends_with("fé")
        assert !word.starts_with("cafés") && !word.ends_with("cafés")
      }`, { libraries });
    const empty = await test("namespace demo").catch((error: Error) => error.message);
    const value = await run(`namespace demo
      pub fn main() -> i64 {
        let items: Vec<i64> = [1, 2]
        items.set(0, 21) ?? ()
        let last = items.pop() ?? 0
        let first = items.get(0) ?? 0
        items.clear()
        double(first) + last
      }`, { libraries });
    const strings = await run(String.raw`namespace demo
      pub fn main() -> str {
        let words: Vec<str> = ["café", "a\"b", "one\ntwo", " hi ".trim().repeat(2)]
        std.json.encode(words)
      }`);
    return { report, empty, value, strings };
  });
  assert.deepEqual(report, {
    passed: 4, failed: 1, skipped: 0,
    tests: [
      { name: "demo.addition", status: "pass", detail: "" },
      { name: "demo.bad result", status: "fail", detail: "assertion_failed" },
      { name: "demo.after failure", status: "pass", detail: "" },
      { name: "demo.time", status: "pass", detail: "" },
      { name: "demo.text", status: "pass", detail: "" }
    ]
  });
  assert.match(String(empty), /No tests found/);
  assert.equal(value, "44");
  assert.deepEqual(JSON.parse(strings), ["café", 'a"b', "one\ntwo", "hihi"]);
});

test("repl examples, editing, tests, sharing, HTML export and download", async t => {
  const page = await openPage(t, "dist/site/repl/index.html");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const waitFor = async (part: string) => {
    await page.waitForFunction(part => document.querySelector("#output")?.textContent.includes(part), part);
  };
  await waitFor("Hello from Blood!");
  for (const [label, expected] of [
    ["Dice & JSON", "[2,2,1,1,5,1]"], ["Strings", "red + green + blue"],
    ["JSON & collections", "coffee × 2\ntea × 3"], ["Leap years", "29"], ["Type error", "type_mismatch"], ["Unit tests", "2 passed"]
  ]) {
    await page.selectOption("#example", { label });
    await waitFor(expected);
  }
  const edited = (await page.inputValue("#source")).replace("== 42", "== 41");
  await page.fill("#source", edited);
  await waitFor("1 passed, 1 failed");
  await page.click("#copy");
  await page.waitForSelector("#notice:text('HTML copied')");
  const html = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(html.includes('type="text/blood" data-test') && html.includes(edited));
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
  assert.equal(download.suggestedFilename(), "main.blood");
  const { readFile } = await import("node:fs/promises");
  assert.equal(await readFile(await download.path(), "utf8"), edited);

  await page.click("#share");
  await page.waitForSelector("#notice:text('Link copied')");
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(page.url(), shared);
  await page.reload();
  await waitFor("Review this shared source");
  assert.equal(await page.isChecked("#live"), false);
  assert.equal(await page.inputValue("#source"), edited);
  await page.keyboard.press("Control+Enter");
  await waitFor("1 passed, 1 failed");

  await serveLoader(page);
  await page.route("https://example.test/copied", route => route.fulfill({ contentType: "text/html", body: html }));
  await page.goto("https://example.test/copied");
  assert.match((await outputs(page, 1))[0], /FAIL  math.doubles.*assertion_failed/);
});

test("data-output routes plain text and bubbling events identify results and errors", { timeout: 120000 }, async t => {
  const page = await openPage(t, "empty.html");
  const events = await page.evaluate(async () => {
    document.body.innerHTML = `
      <h1 id="answer"></h1><pre id="report"></pre>
      <script id="hello" type="text/blood" data-output="#answer">
        namespace hello
        pub fn main() -> str { "<em>hello</em>" }
      </script>
      <script id="checks" type="text/blood" data-output="#report" data-test>
        namespace checks
        test "failure" { assert false }
      </script>
      <script id="missing" type="text/blood" data-output="#nowhere">ignored</script>
      <script id="invalid" type="text/blood" data-output="[">ignored</script>
      <script id="bad" type="text/blood">
        namespace bad
        pub fn main() -> i64 { "no" }
      </script>
      <script id="after" type="text/blood">
        namespace after
        pub fn main() -> i64 { 42 }
      </script>`;
    const events: unknown[] = [];
    const done = new Promise<void>(resolve => {
      document.addEventListener("blood:result", event => {
        const id = (event.target as HTMLElement).id;
        events.push([id, typeof event.detail === "string" ? event.detail : event.detail.failed]);
        if (id === "after") resolve();
      });
      document.addEventListener("blood:error", event => {
        events.push([(event.target as HTMLElement).id, event.detail instanceof Error, event.detail.location?.line ?? null]);
      });
      document.addEventListener("blood:progress", event => {
        if ((event.target as HTMLElement).id === "hello") events.push(event.detail);
      });
      document.querySelector<HTMLScriptElement>("#hello")!.addEventListener("blood:result", () => {
        events.push(document.querySelector("#answer")!.textContent);
      });
    });
    await import("/dist/auto.js");
    await done;
    return events;
  });
  assert.deepEqual(events, [
    "downloading", "compiling", "linking", "running",
    "<em>hello</em>", ["hello", "<em>hello</em>"], ["checks", 1], ["missing", true, null],
    ["invalid", true, null], ["bad", true, 3], ["after", "42"]
  ]);
  assert.equal(await page.locator("#answer em").count(), 0);
  assert.match(await page.locator("#report.blood-tests.blood-error").innerText(), /1 failed/);
  assert.equal(await page.locator(".blood-output").count(), 4);
  assert.equal(await page.locator(".blood-output").last().textContent(), "42");
});

test("cancellation during compiler loading leaves concurrent callers intact", async t => {
  const page = await openPage(t, "empty.html");
  let requests = 0;
  await page.route("**/compiler.wasm.gz", async route => {
    requests++;
    await page.evaluate(() => window.dispatchEvent(new Event("cancel-load")));
    await route.fallback();
  });
  const values = await page.evaluate(async () => {
    const { run, test } = await import("/dist/index.js");
    const source = "namespace example\npub fn main() -> i64 { 42 }";
    const canceled = await run(source, { signal: AbortSignal.abort() }).catch(e => e.name);
    const controller = new AbortController();
    window.addEventListener("cancel-load", () => controller.abort("stop loading"), { once: true });
    const suite = test('namespace example\ntest "ok" { assert true }', { signal: controller.signal });
    return [canceled, ...await Promise.all([suite.catch(error => error), run(source)])];
  });
  assert.deepEqual(values, ["AbortError", "stop loading", "42"]);
  assert.equal(requests, 1);
});

test("aborting an active worker terminates it and a subsequent run succeeds", async t => {
  const page = await openPage(t, "empty.html");
  const results = await page.evaluate(async () => {
    const { run } = await import("/dist/index.js");
    const controller = new AbortController();
    let stopped = 0;
    const Original = Worker;
    window.Worker = class extends Original {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        queueMicrotask(() => controller.abort());
      }
      terminate() { stopped++; super.terminate(); }
    };
    const source = "namespace demo\npub fn main() -> i64 { 42 }";
    const name = await run(source, { signal: controller.signal }).catch(e => e.name);
    window.Worker = Original;
    return [name, stopped, await run(source)];
  });
  assert.deepEqual(results, ["AbortError", 1, "42"]);
});

test("repl opens local files paused, selects diagnostic ranges, stops and reruns", async t => {
  const page = await openPage(t, "dist/site/repl/index.html");
  await page.waitForFunction(() => document.querySelector("#output")!.textContent.includes("Hello from Blood!"));
  const source = 'namespace demo\n' + '// café 💧\n'.repeat(32) + 'pub fn main() -> i64 { "érr" }';
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("#open")]);
  await chooser.setFiles({ name: "demo.blood", mimeType: "text/plain", buffer: Buffer.from(source) });
  await page.waitForSelector("#output:text('Review this local file')");
  assert.equal(await page.isChecked("#live"), false);
  assert.equal(await page.inputValue("#source"), source);
  assert.equal(await page.locator("#filename").textContent(), "demo.blood");
  await page.click("#run");
  await page.click("#output mark");
  assert.match(await page.locator("#output").innerText(), /demo\.blood:34:24/);
  const selection = await page.locator("#source").evaluate((el: HTMLTextAreaElement) =>
    [document.activeElement === el, el.value.slice(el.selectionStart, el.selectionEnd), el.scrollTop > 0]);
  assert.deepEqual(selection, [true, '"érr"', true]);
  await page.fill("#source", source.replace('"érr"', "42"));
  assert.equal(await page.locator("#output button").count(), 0);
  await page.evaluate(() => {
    const button = document.querySelector<HTMLButtonElement>("#run")!;
    button.click();
    if (!button.textContent.includes("stop")) throw Error("No Stop button");
    button.click();
  });
  assert.equal(await page.locator("#status").textContent(), "stopped");
  await page.click("#run");
  await page.waitForFunction(() => document.querySelector("#output")!.textContent === "42");
  await page.setInputFiles("#file", { name: "large.blood", mimeType: "text/plain", buffer: Buffer.alloc(65537) });
  assert.match(await page.locator("#notice").innerText(), /64 KiB/);
  assert.equal(await page.inputValue("#source"), source.replace('"érr"', "42"));
  await page.setInputFiles("#file", { name: "demo_tests.blood", mimeType: "text/plain",
    buffer: Buffer.from('namespace demo\ntest "ok" { assert true }') });
  await page.waitForSelector("#filename:text('demo_tests.blood')");
  assert.equal(await page.inputValue("#mode"), "test");
  await page.click("#run");
  await page.waitForSelector("#output:text('1 passed')");
  await page.locator("#source").evaluate(element => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(["namespace app\npub fn main() -> i64 { 7 }"], "drop.blood"));
    element.dispatchEvent(new DragEvent("drop", { dataTransfer, cancelable: true }));
  });
  await page.waitForSelector("#filename:text('drop.blood')");
  assert.equal(await page.inputValue("#mode"), "run");
  assert.equal(await page.isChecked("#live"), false);
  assert.match(await page.locator("#output").innerText(), /Review this local file/);
});

test("Blood Web tags load one optional module and isolate two source islands and a compiled island", async t => {
  const page = await openPage(t, "examples/web/index.html");
  await page.waitForFunction(() => document.querySelectorAll("[data-bw-hydrated]").length === 3);
  assert.equal(await page.locator(".blood-output").count(), 0);
  assert.equal(await page.evaluate(() =>
    performance.getEntriesByType("resource").filter(r => r.name.endsWith("/blood-web.js")).length), 1);
  for (const root of ["#preview", "#compiled"]) {
    await page.locator(root).getByRole("button", { name: "Increment" }).click();
    await page.waitForFunction(sel => document.querySelector(sel)?.textContent === "1", root + " .counter__val");
    if (root === "#preview") assert.equal(await page.locator("#preview :focus").getAttribute("aria-label"), "Increment");
    await page.locator(root).getByRole("button", { name: "Decrement" }).click();
    await page.waitForFunction(sel => document.querySelector(sel)?.textContent === "0", root + " .counter__val");
  }
  await page.evaluate(() => {
    const button = document.querySelector<HTMLButtonElement>("#preview [aria-label=Increment]")!;
    for (let i = 0; i < 25; i++) button.click();
  });
  await page.waitForFunction(() => document.querySelector("#preview .counter__val")?.textContent === "25");
  assert.equal(await page.locator("#compiled .counter__val").textContent(), "0");
  await page.getByText("+5", { exact: true }).click();
  await page.waitForSelector(".points:text('Score: 15')");
  await page.getByText("Reset", { exact: true }).click();
  await page.waitForSelector(".points:text('Score: 0')");
});

test("ESM mount skips the compiler for Wasm and cleans up compiled and source islands", async t => {
  const page = await openPage(t, "empty.html");
  const result = await page.evaluate(async () => {
    const { mount } = await import("/dist/index.js");
    const loaded = (name: string) => performance.getEntriesByType("resource").some(r => r.name.endsWith(name));
    if (loaded("blood-web.js")) throw Error("Web package loaded eagerly");
    const target = document.body.appendChild(document.createElement("div"));
    const phases: string[] = [];
    const onProgress = (phase: string) => phases.push(phase);
    const wasm = await mount(target, new URL("/dist/site/counter.wasm", location.href), {
      onProgress,
      features: ["host", "net", "motion"], props: new Uint8Array()
    });
    if (loaded("compiler.wasm.gz")) throw Error("Unexpected compiler load");
    wasm.unmount();
    if (target.childNodes.length) throw Error("Compiled island still mounted");
    const source = await (await fetch("/dist/site/counter.blood")).text();
    const controller = new AbortController();
    const edited = source.replace("0i64", "17i64")
      .replace('label: str = ""', 'label: str = "<em>🩸</em>"')
      .replace('v.cls_text("span", "counter__label"', 'v.cls_text("button", "counter__label"')
      .replace('label: "Increment"', 'label: "Increment", title: "café 🩸", disabled: true');
    await mount(target, edited, { signal: controller.signal, onProgress });
    const initial = target.textContent;
    if (target.querySelector("em")) throw Error("Rendered source as markup");
    if (!target.querySelector('button.counter__label')) throw Error("Missing plain button");
    if (!target.querySelector('button[type=button][disabled][title="café 🩸"]')) throw Error("Lost button attributes");
    controller.abort();
    const invalid = await mount(target, source.replace('v.cls("div"', 'v.cls("script"'))
      .then(() => "unexpected success", error => error.message);
    return [initial, invalid, target.childNodes.length, target.hasAttribute("data-bw-hydrated"), phases];
  });
  assert.equal(result[0], "<em>🩸</em>-17+");
  assert.match(String(result[1]), /cannot mount script elements/);
  assert.deepEqual(result.slice(2), [0, false, ["running", "downloading", "compiling", "linking", "running"]]);
});

test("Web repl runs edited Blood, supports stop and exports a working HTML mount", async t => {
  const page = await openPage(t, "dist/site/repl/index.html#example=counter");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.waitForSelector("#output .counter");
  const updated = (await page.inputValue("#source")).replace("+= 1i64", "+= 9i64");
  await page.fill("#source", updated);
  await page.getByRole("button", { name: "Increment" }).click();
  await page.waitForSelector(".counter__val:text('9')");
  await page.click("#run");
  assert.equal(await page.locator("#output").textContent(), "");
  await page.click("#copy");
  await page.waitForSelector("#notice:text('HTML copied')");
  const html = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(html.includes('data-mount="#app"'));
  await page.click("#share");
  await page.waitForSelector("#notice:text('Link copied')");
  assert.equal(page.url(), await page.evaluate(() => navigator.clipboard.readText()));
  await page.reload();
  await page.waitForSelector("#output:text('Review this shared source')");
  assert.equal(await page.inputValue("#mode"), "web");
  assert.equal(await page.isChecked("#live"), false);

  await serveLoader(page);
  await page.route("https://example.test/embedded", route => route.fulfill({ contentType: "text/html", body: html }));
  await page.goto("https://example.test/embedded");
  await page.getByRole("button", { name: "Increment" }).click();
  await page.waitForSelector(".counter__val:text('9')");
});

async function serveLoader(page: Page) {
  await page.route("https://unpkg.com/run-blood@latest/dist/**", route => {
    const file = new URL(route.request().url()).pathname.split("/").pop();
    return route.fulfill({ path: "dist/site/" + file, headers: { "Access-Control-Allow-Origin": "*" } });
  });
}

test("cross-origin module loader skips the compiler for Wasm and shares it for source", async t => {
  const page = await openPage(t, "empty.html");
  await serveLoader(page);
  const files: string[] = [];
  page.on("request", req => files.push(new URL(req.url()).pathname.split("/").pop()!));
  const base = "https://unpkg.com/run-blood@latest/dist/";
  await page.route("https://example.test/native", route => route.fulfill({
    contentType: "text/html", body: `<!doctype html>
      <script type="module" src="${base}auto.js"></script>
      <div id="app"></div>
      <script type="text/blood" data-mount="#app" src="/dist/site/counter.wasm"></script>`
  }));
  await page.goto("https://example.test/native");
  await page.getByRole("button", { name: "Increment" }).click();
  await page.waitForSelector(".counter__val:text('1')");
  assert.deepEqual(files, ["native", "auto.js", "index.js", "blood-web.js", "counter.wasm"]);
  const values = await page.evaluate(() => Promise.all([1, 2].map(i =>
    window.RunBlood.run(`namespace demo\npub fn main() -> i64 { ${i} }`))));
  assert.deepEqual(values, ["1", "2"]);
  assert.equal(files.filter(file => file === "compiler.wasm.gz").length, 1);
  assert.equal(files.filter(file => file === "clang.gz").length, 1);
});

test("embeds run built-in examples and keep shared edits paused until Run", async t => {
  const page = await openPage(t, "dist/site/repl/index.html#example=counter");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.waitForSelector("#output .counter");
  const embed = async () => {
    await page.click("#embed");
    await page.getByRole("button", { name: "Copy iframe" }).click();
    await page.waitForSelector("#notice:text('Embed copied')");
    return page.evaluate(() => navigator.clipboard.readText());
  };
  const demo = await embed();
  assert.ok(demo.includes("?embed#example=counter"));
  const edited = (await page.inputValue("#source")).replace("+= 1i64", "+= 8i64") + '\n// & # + 🩸 </script>';
  await page.fill("#source", edited);
  const custom = await embed();
  assert.ok(!custom.includes("</script>"));
  await page.route("https://example.test/article", r => r.fulfill({
    contentType: "text/html", body: `<!doctype html><div style="width:360px">${custom}</div>${demo}`
  }));
  await page.goto("https://example.test/article");
  const frame = page.frameLocator("iframe").first();
  const builtIn = page.frameLocator("iframe").last();
  await builtIn.getByRole("button", { name: "Increment" }).click();
  await builtIn.locator(".counter__val:text('1')").waitFor();
  assert.equal(await frame.locator("#source").inputValue(), edited);
  assert.equal(await frame.locator("#filename").textContent(), "counter.blood");
  assert.equal(await frame.locator("#live").isChecked(), false);
  assert.equal(await frame.locator("body").evaluate(() => performance.getEntriesByType("resource")
    .some(r => r.name.endsWith("/compiler.wasm.gz"))), false);
  await frame.locator("#run").click();
  await frame.getByRole("button", { name: "Increment" }).click();
  await frame.locator(".counter__val:text('8')").waitFor();
  await frame.locator("#source").fill(edited + "!");
  const full = new URL((await frame.locator("#expand").getAttribute("href"))!);
  assert.equal(full.search, "");
  assert.equal(new URLSearchParams(full.hash.slice(1)).get("source"), edited + "!");
  await page.goto(full.href);
  assert.equal(await page.inputValue("#source"), edited + "!");
});

test("repl fills the viewport and resizes both pane layouts", async t => {
  const page = await openPage(t, "dist/site/repl/index.html");
  await page.waitForSelector("#output:text('Hello from Blood!')");
  const divider = page.getByRole("separator");
  for (const [width, height] of [[1120, 720], [320, 650]]) {
    await page.setViewportSize({ width, height });
    const stacked = width < 768;
    await page.waitForSelector('[aria-orientation="' + (stacked ? "horizontal" : "vertical") + '"]');
    assert.deepEqual(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]), [width, height]);
    await divider.press(stacked ? "ArrowDown" : "ArrowRight");
    assert.equal(await divider.getAttribute("aria-valuenow"), "60");
    const box = (await divider.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(width / 3, height / 3);
    await page.mouse.up();
    assert.ok(Number(await divider.getAttribute("aria-valuenow")) < 40);
    await divider.dblclick();
    assert.equal(await divider.getAttribute("aria-valuenow"), "55");
  }
});

test("plain tags auto-mount Web apps while strings, comments and main skip the renderer", async t => {
  const page = await openPage(t, "empty.html");
  await page.route("https://example.test/plain", r => r.fulfill({ contentType: "text/html", body: `<!doctype html>
    <script type="module" src="/dist/auto.js"></script><body>
    <script type="text/blood">namespace example
      // pub fn app() -> web.App<State, Msg, Props>
      pub fn main() -> str { "fn app() -> web.App<" }
    </script>` }));
  await page.goto("https://example.test/plain");
  assert.deepEqual(await outputs(page, 1), ["fn app() -> web.App<"]);
  assert.equal(await page.evaluate(() => "BloodInline" in window), false);
  const webLoads = () => page.evaluate(() => performance.getEntriesByType("resource")
    .filter(r => r.name.endsWith("/blood-web.js")).length);
  assert.equal(await webLoads(), 0);
  const { readFile } = await import("node:fs/promises");
  const score = await readFile("examples/web/score.blood", "utf8");
  await page.route("https://example.test/ui/score.blood", r => r.fulfill({
    body: score.replace("s.points += 5i64", "s.points += rules.step()")
  }));
  await page.route("https://example.test/ui/rules.blood", r => r.fulfill({
    body: "namespace rules\npub fn step() -> i64 { 5 }"
  }));
  await page.route("https://example.test/auto", r => r.fulfill({ contentType: "text/html", body: `<!doctype html>
    <script type="module" src="/dist/auto.js"></script><body>
    <script type="text/blood">${score}</script>
    <script type="text/blood" src="/dist/site/counter.blood"></script>
    <script type="text/blood" src="/dist/site/counter.wasm"></script>
    <div id="score"></div>
    <script type="text/blood" data-mount="#score" src="/ui/score.blood"></script>` }));
  await page.goto("https://example.test/auto");
  await page.waitForFunction(() => document.querySelectorAll("[data-bw-hydrated]").length === 4);
  await page.locator(".blood-output").first().getByText("+5").click();
  await page.waitForSelector(".points:text('Score: 15')");
  assert.equal(await webLoads(), 1);
});

test("the MDX guide uses run-blood on demand for examples, tests and the official counter", async t => {
  const page = await openPage(t, "dist/site/docs/index.html");
  const calls = () => page.evaluate(() => performance.getEntriesByType("resource")
    .filter(r => /compiler\.wasm\.gz|blood-web\.js/.test(r.name)).length);
  assert.equal(await calls(), 1);
  assert.equal(await page.locator('[data-mode="run"] a').first().evaluate((a: HTMLAnchorElement) =>
    new URLSearchParams(a.hash.slice(1)).get("file")), "main.blood");
  assert.equal(await page.locator("aside nav a").count(), await page.locator("article :is(h2,h3)").count());
  await page.setViewportSize({ width: 390, height: 800 });
  await page.click("aside button");
  await page.click("aside a[href='#show-progress']");
  await page.waitForSelector("aside button[aria-expanded=false]");
  await page.waitForSelector("aside a[href='#show-progress'][aria-current]", { state: "attached" });
  await page.setViewportSize({ width: 1200, height: 800 });
  const demo = (mode: string) => page.locator(`[data-mode="${mode}"]`);
  await demo("run").getByText("Run", {exact:true}).click();
  await demo("run").getByText("42", {exact:true}).waitFor();
  await demo("test").getByText("Run tests").click();
  await demo("test").getByText(/2 passed/).waitFor();
  assert.equal(await calls(), 2);
  await demo("web").getByText("Run", {exact:true}).click();
  await demo("web").getByRole("button", { name: "Increment" }).click();
  await demo("web").locator(".counter__val:text('1')").waitFor();
  assert.equal(await calls(), 2);
  await demo("web").getByText("Stop", {exact:true}).click();
  assert.equal(await demo("web").locator(".counter").count(), 0);
  const link = await demo("run").getByRole("link").getAttribute("href");
  assert.ok(link?.includes("repl/") && decodeURIComponent(link).includes("namespace"));
});

test("REPL highlights and shares a project while keeping the entry point separate from the open tab", async t => {
  const page = await openPage(t, "dist/site/repl/index.html");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.waitForSelector("#syntax span:text('fn')");
  await page.uncheck("#live");
  const main = "namespace app\npub fn main() -> i64 { math.add(20, 22) }";
  const math = "namespace math\npub fn add(a: i64, b: i64) -> i64 { a + b }";
  await page.fill("#source", main);
  await page.click("#add");
  await page.fill("#value", "math");
  await page.click("dialog [type=submit]");
  await page.fill("#source", math);
  await page.waitForFunction(() => document.querySelector("#syntax")!.textContent ===
    document.querySelector<HTMLTextAreaElement>("#source")!.value + "\n");
  await page.click("#run");
  await page.waitForSelector("#output:text('42')");
  await page.click("#copy");
  await page.waitForSelector("#notice:text('HTML copied')");
  const html = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(html.includes("data-library") && html.indexOf(math) < html.indexOf(main));
  await page.click("#share");
  await page.waitForSelector("#notice:text('Link copied')");
  assert.deepEqual(new URLSearchParams(new URL(page.url()).hash.slice(1)).getAll("source"), [main, math]);
  await page.reload();
  await page.waitForSelector("#output:text('Review this shared source')");
  assert.equal(await page.inputValue("#source"), math);
  assert.equal(await page.isChecked("#live"), false);
  await page.fill("#source", math.replace("a + b", '"wrong"'));
  await page.click("#tabs [data-entry]");
  await page.click("#run");
  await page.click("#output button");
  assert.equal(await page.textContent("#filename"), "math.blood");
  assert.equal(await page.evaluate(() => window.getSelection()?.toString()), '"wrong"');
  await page.fill("#source", math);
  await page.click("#run");
  await page.waitForSelector("#output:text('42')");
});

test("REPL imports public GitHub sources and Gists paused, rejects other hosts and snapshots files", async t => {
  const page = await openPage(t, "dist/site/repl/index.html");
  const main = "namespace app\npub fn main() -> i64 { math.add(20, 22) }";
  const math = "namespace math\npub fn add(a: i64, b: i64) -> i64 { a + b }";
  await page.route("https://raw.githubusercontent.com/demo/app/main/main.blood", route =>
    route.fulfill({ body: main, headers: { "Access-Control-Allow-Origin": "*" } }));
  await page.route("https://api.github.com/gists/abcdef1234", route =>
    route.fulfill({ json: { files: {
      lib: { filename: "math.blood", content: math }, entry: { filename: "main.blood", content: main },
      other: { filename: "README.md", content: "Ignored" }
    } }, headers: { "Access-Control-Allow-Origin": "*" } }));
  await page.click("#github");
  await page.fill("#value", "https://github.com/demo/app/blob/main/main.blood");
  await page.click("dialog [type=submit]");
  await page.waitForSelector("#output:text('Review this GitHub import')");
  assert.equal(await page.inputValue("#source"), main);
  assert.equal(await page.isChecked("#live"), false);
  await page.evaluate(() => { location.hash = "github=https://gist.github.com/demo/abcdef1234"; });
  await page.waitForSelector("#tabs button:text('math.blood')");
  assert.equal(await page.textContent("#filename"), "main.blood");
  assert.equal(await page.isChecked("#live"), false);
  await page.click("#run");
  await page.waitForSelector("#output:text('42')");
  await page.evaluate(() => { location.hash = "github=https://github.com.invalid/demo/app/blob/main/main.blood"; });
  await page.waitForSelector("#notice:text('GitHub')");
  assert.equal(await page.inputValue("#source"), main);
});

test("check refuses unmarked compilers before sending any source to a worker", async t => {
  const page = await openPage(t, "empty.html");
  // A valid but unrelated module must never receive user source.
  await page.route("**/compiler.wasm.gz", route =>
    route.fulfill({ body: Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]) }));
  let workers = 0;
  page.on("worker", () => workers++);
  await assert.rejects(page.evaluate(async () => {
    const { check } = await import("/dist/index.js");
    return check("namespace app\npub fn main() -> i64 { 42 }");
  }), /Incompatible Blood compiler/);
  assert.equal(workers, 0);
});

test("check and diagnostics check unused declarations and libraries without executing main", async t => {
  const page = await openPage(t, "empty.html");
  const result = await page.evaluate(async () => {
    const { check, diagnostics, run } = await import("/dist/index.js");
    const trap = "namespace app\nfn div(n: i64) -> i64 { 1i64 / n }\npub fn main() -> i64 { div(0) }";
    const library = "namespace helper\npub fn inc(n: i64) -> i64 { n + 1 }";
    const first = 'namespace app\npub fn main() -> i64 { 7 }\n// 💧\nfn bad() -> i64 { "oops" }';
    const second = "namespace other\npub fn broken() -> str { 123 }";
    const options = { filename: "app.blood", libraries: { "other.blood": second } };
    const errors = await diagnostics(first, options);
    return {
      trap: await check(trap), rejected: await run(trap).then(() => false, () => true),
      library: await check(library), empty: await diagnostics(library),
      valid: await check(first, options),
      errors: errors.map(({ message, location, severity }) => ({
        message, severity, location, selected: location && (location.filename === "app.blood" ? first : second)
          .slice(location.start, location.end)
      })),
      syntax: await diagnostics("namespace a\nfn main() -> i64 {", {
        libraries: { "b.blood": "namespace b\nfn bad( -> i64 {}" }
      }),
      aborted: await check(first, { signal: AbortSignal.abort() }).catch(e => e.name)
    };
  });
  assert.equal(result.trap, true);
  assert.equal(result.rejected, true);
  assert.equal(result.library, true);
  assert.deepEqual(result.empty, []);
  assert.equal(result.valid, false);
  assert.equal(result.aborted, "AbortError");
  assert.deepEqual(result.errors.map(e => e.selected).sort(), ['"oops"', "123"]);
  assert.equal(result.errors.find(e => e.location?.filename === "app.blood")?.location?.line, 4);
  assert.ok(result.errors.every(e => e.severity === "error" && e.message.includes("type_mismatch")));
  assert.deepEqual(result.syntax.map(e => e.location?.filename).sort(), ["b.blood", "main.blood"]);
});

test("preload shares compilation, retries failures, and runFile resolves URLs and honors cancellation", async t => {
  const page = await openPage(t, "empty.html");
  let requests = 0;
  await page.route("**/compiler.wasm.gz", route => ++requests === 1 ? route.fulfill({ status: 503 }) : route.fallback());
  await page.route("**/gone.blood", route => route.fulfill({ status: 404 }));
  await page.route("**/bad.blood", route => route.fulfill({ body: 'namespace bad\npub fn main() -> i64 { "" }' }));
  const result = await page.evaluate(async () => {
    const api = await import("/dist/index.js");
    await import("/dist/auto.js");
    const { preload, runFile } = window.RunBlood;
    const failed = await preload().catch(e => e.message);
    const controller = new AbortController();
    const cancel = preload({ signal: controller.signal }).catch(e => e.name);
    const ready = api.preload();
    controller.abort();
    await ready;
    document.head.append(Object.assign(document.createElement("base"), { href: "/examples/files/" }));
    const options = { libraries: { "math.blood": "namespace math\npub fn add(a:i64,b:i64)->i64 { a+b }" } };
    return {
      failed, canceled: await cancel,
      relative: await runFile("main.blood", options),
      absolute: await api.runFile(new URL("main.blood", document.baseURI), options),
      missing: await runFile("gone.blood").catch(e => e.message),
      bad: await runFile("bad.blood", { filename: "custom.blood" }).catch(e => e.location.filename),
      aborted: await runFile("main.blood", { signal: AbortSignal.abort() }).catch(e => e.name)
    };
  });
  assert.equal(requests, 2);
  assert.match(result.failed, /503/);
  assert.equal(result.canceled, "AbortError");
  assert.equal(result.relative, "42");
  assert.equal(result.absolute, "42");
  assert.match(result.missing, /gone.blood.*404/);
  assert.equal(result.bad, "custom.blood");
  assert.equal(result.aborted, "AbortError");
});

test("createProject snapshots edits, switches entries and can mount a Web app", async t => {
  const page = await openPage(t, "empty.html");
  const result = await page.evaluate(async () => {
    const { createProject } = await import("/dist/index.js");
    const project = createProject({
      "lib.blood": "namespace lib\npub fn answer() -> i64 { 42 }",
      "main.blood": "namespace app\npub fn main() -> i64 { lib.answer() }"
    });
    const first = project.run();
    project.files.set("lib.blood", "namespace lib\npub fn answer() -> i64 { 41 }");
    const second = await project.run();
    project.files.set("unit.blood", 'namespace unit\ntest "value" { assert lib.answer() == 41 }');
    project.entry = "unit.blood";
    const passed = (await project.test()).passed;
    const ok = await project.check();
    project.files.delete("lib.blood");
    const errors = await project.diagnostics();
    project.files.delete("unit.blood");
    const missing = await project.run().catch(e => e.message);
    const source = await (await fetch("/dist/site/counter.blood")).text();
    const view = createProject({ "counter.blood": source });
    const root = document.body.appendChild(document.createElement("div"));
    const island = await view.mount(root);
    const mounted = !!root.querySelector("button");
    island.unmount();
    return { first: await first, second, passed, ok, errors, missing, mounted, cleared: !root.childElementCount };
  });
  assert.equal(result.first, "42");
  assert.equal(result.second, "41");
  assert.equal(result.passed, 1);
  assert.ok(result.ok && result.errors.length && result.mounted && result.cleared);
  assert.match(result.missing, /Missing entry file: unit.blood/);
});

test("scans serialize new scripts, reuse preceding libraries and leave siblings alone", async t => {
  const page = await openPage(t, "empty.html");
  const result = await page.evaluate(async () => {
    const { scan } = await import("/dist/index.js");
    const tag = (source: string) => {
      const el = document.createElement("script");
      el.type = "text/blood";
      el.text = source;
      return el;
    };
    const lib = tag("namespace math\npub fn answer() -> i64 { 42 }");
    lib.dataset.library = "";
    document.body.append(lib);
    await import("/dist/auto.js");
    const a = tag("namespace app\npub fn main() -> i64 { math.answer() }");
    const b = tag('namespace b\npub fn main() -> str { "ok" }');
    document.body.append(a, b);
    const events: string[] = [];
    document.addEventListener("blood:result", e => events.push(String(e.detail)));
    await Promise.all([scan(a), window.RunBlood.scan(a)]);
    const first = events.slice();
    await scan();
    await scan();
    const detached = document.createDocumentFragment();
    detached.append(tag("namespace demo\npub fn main() -> i64 { 7 }"));
    await scan(detached);
    return [first, events, detached.querySelector("pre")?.textContent];
  });
  assert.deepEqual(result, [["42"], ["42", "ok"], "7"]);
});

test("highlight loads Shiki on demand, escapes HTML and leaves formatting to a provider", async t => {
  const page = await openPage(t, "empty.html");
  const result = await page.evaluate(async () => {
    const { format, highlight } = await import("/dist/index.js");
    const source = 'namespace demo\npub fn main() -> str { "<img src=x>" }';
    const assets = () => performance.getEntriesByType("resource").map(r => new URL(r.name).pathname);
    const formatted = await format(source, async code => code + "\n");
    const before = assets();
    const checks = [];
    for (const lang of ["blood", "html"] as const) {
      const code = lang === "html" ? `<script type="text/blood">${source}</script>` : source;
      const template = document.createElement("template");
      template.innerHTML = await highlight(code, lang);
      const block = template.content.querySelector("code")!;
      checks.push(block.textContent === code && !block.querySelector("script,img") &&
        [...block.querySelectorAll("span")].some(span => span.textContent?.trim() === "fn"));
    }
    return { checks, formatted: formatted === source + "\n", before, after: assets() };
  });
  assert.ok(result.formatted);
  assert.deepEqual(result.checks, [true, true]);
  assert.ok(!result.before.includes("/dist/highlight.js"));
  assert.deepEqual(result.after.filter(p => /highlight|compiler|blood-web/.test(p)), ["/dist/highlight.js"]);
});

test("upstream parameterized cases, text, vectors and structured JS results", async t => {
  const page = await openPage(t, "empty.html");
  const result = await page.evaluate(async () => {
    const { test, runJSON, createProject } = await import("/dist/index.js");
    const report = await test(`namespace demo
      test "multiple seeds"(seed: u64) { assert seed == 0 }
      test "inputs"(seed: u64, x: u64) { assert x == x }
      test "text" {
        let s = ""
        s.push_bool(true)
        s.push_byte(std.text.ascii_upper(97u8))
        s.push_scalar(233u32)
        assert s == "trueAé" && std.text.is_ascii_hexdigit(65u8)
      }`);
    const source = `namespace demo
      pub fn main() -> str {
        let xs: Vec<i64> = [1, 2, 3]
        xs.swap(0, 1)
        let first = xs.get_cloned(0) ?? 0
        let removed = xs.swap_remove(1) ?? 0
        let last = xs.try_pop() ?? 0
        let result: Vec<i64> = [first, removed, last]
        std.json.encode(result)
      }`;
    return {
      report, parsed: await createProject({ "main.blood": source }).runJSON(),
      invalid: await runJSON('namespace demo\npub fn main() -> str { "abc" }').catch(e => e.name),
      property: await test('namespace demo\nprop "p"(n: u64) { assert n == n }').catch(e => e.message)
    };
  });
  assert.equal(result.report.passed, 2);
  assert.equal(result.report.failed, 1);
  assert.match(result.report.tests[0].detail, /1 != 0/);
  assert.deepEqual(result.parsed, [2, 1, 3]);
  assert.equal(result.invalid, "SyntaxError");
  assert.match(result.property, /Property tests/);
});

test("runWasm sends raw standard input and returns the command output verbatim", async t => {
  const page = await openPage(t, "empty.html");
  const result = await page.evaluate(async () => {
    const { runWasm } = await import("/dist/index.js");
    const response = await fetch("/dist/sample.wasm");
    const module = await WebAssembly.compile(await response.arrayBuffer());
    const stdin = '["Ada","Bob","Ada"]';
    return [
      await runWasm(module, { stdin }),
      await runWasm(module, { signal: AbortSignal.abort() }).catch(e => e.name),
      await runWasm(module, { stdin: "x".repeat(262145) }).catch(e => e.message)
    ];
  });
  assert.deepEqual(result, ["[2,2]", "AbortError", "Input exceeds 256 KiB."]);
});

test("blood-app upgrades, applies typed props and cleans up across edits and reconnections", async t => {
  const page = await openPage(t, "empty.html");
  const result = await page.evaluate(async () => {
    const app = document.createElement("blood-app");
    app.setAttribute("src", "/dist/site/counter.wasm");
    app.setAttribute("start", "10");
    app.setAttribute("prop-label", "Score");
    const events: string[] = [];
    for (const key of ["mount", "unmount", "error"]) app.addEventListener("blood:" + key, () => events.push(key));
    const next = () => new Promise<string>(resolve => {
      app.addEventListener("blood:mount", () => resolve(app.textContent!), { once: true });
    });
    const initial = next();
    document.body.append(app);
    await import("/dist/auto.js");
    const before = await initial;
    app.querySelector<HTMLButtonElement>("[aria-label=Increment]")!.click();
    const clicked = app.textContent;
    app.classList.add("example");
    await new Promise(r => setTimeout(r, 20));
    const updated = next();
    app.setAttribute("props", JSON.stringify({ label: "<em>💧</em>", start: -4 }));
    const after = await updated;
    if (app.querySelector("em")) throw Error("Props rendered as HTML");
    app.remove();
    const removed = !app.childNodes.length && !app.hasAttribute("data-bw-hydrated");
    app.removeAttribute("props");
    const again = next();
    document.body.append(app);
    const restored = await again;
    app.remove();
    return { before, clicked, after, removed, restored, events, compiled: performance.getEntriesByType("resource")
      .some(r => r.name.endsWith("compiler.wasm.gz")) };
  });
  assert.deepEqual(result, {
    before: "Score-10+", clicked: "Score-11+", after: "<em>💧</em>--4+", removed: true, restored: "Score-10+",
    events: ["mount", "unmount", "mount", "unmount", "mount", "unmount"], compiled: false
  });
});

test("JSON props use the island's own encoder across script tags, modules and custom elements", async t => {
  const page = await openPage(t, "empty.html");
  await page.evaluate(async () => {
    document.body.innerHTML = `<script type="text/blood" src="/dist/site/counter.wasm" data-props='{"start":9}'></script>`;
    await import("/dist/auto.js");
    await window.RunBlood.scan();
    const app = document.createElement("blood-app");
    app.setAttribute("src", "/dist/site/counter.wasm");
    app.setAttribute("props", '{"start":"wrong type"}');
    document.body.append(app);
  });
  assert.equal(await page.locator(".blood-output .counter__val").innerText(), "9");
  await page.waitForSelector("blood-app.blood-error");
  assert.match(await page.locator("blood-app").innerText(), /rejected props/);
  await page.locator("blood-app").evaluate(app => app.setAttribute("props", '["bad"]'));
  await page.waitForSelector("blood-app:text('Expected a JSON object')");
  await page.locator("blood-app").evaluate(app => app.setAttribute("props", '{"start":5}'));
  await page.waitForSelector("blood-app .counter__val:text('5')");
  const label = await page.evaluate(async () => {
    const { mount } = await import("/dist/index.js");
    const root = document.body.appendChild(document.createElement("div"));
    await mount(root, new URL("/dist/site/counter.wasm", location.href), { props: { label: "hi" } });
    return root.textContent;
  });
  assert.equal(label, "hi-0+");
});

test("a disconnected blood-app cancels a pending source load and mounts again on insertion", async t => {
  const page = await openPage(t, "empty.html");
  let finish!: () => void;
  const held = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/slow.blood", async route => {
    await held;
    await route.fulfill({ body: "bad source" }).catch(() => {});
  });
  const pending = page.waitForRequest("**/slow.blood");
  await page.evaluate(async () => {
    await import("/dist/auto.js");
    const app = document.createElement("blood-app");
    app.setAttribute("src", "/slow.blood");
    app.addEventListener("blood:error", () => document.body.dataset.failed = "1");
    document.body.append(app);
  });
  await pending;
  await page.evaluate(() => {
    const app = document.querySelector("blood-app")!;
    app.remove();
    app.setAttribute("src", "/dist/site/counter.blood");
    document.body.append(app);
  });
  finish();
  await page.waitForSelector("blood-app .counter");
  await page.getByRole("button", { name: "Increment" }).click();
  await page.waitForSelector(".counter__val:text('1')");
  assert.equal(await page.locator("body").getAttribute("data-failed"), null);
});

test("runWasmJSON uses native Blood JSON, maps and sets in a reusable compiled command", async t => {
  const page = await openPage(t, "empty.html");
  const result = await page.evaluate(async () => {
    const { runWasmJSON } = await import("/dist/index.js");
    const module = await WebAssembly.compileStreaming(fetch("/dist/site/sample.wasm"));
    return [
      await runWasmJSON(module, ["Ada", "Lin", "Ada"]),
      await runWasmJSON(module, ["💧"]),
      await runWasmJSON(module, 3).catch(e => e.message),
      await runWasmJSON(module, undefined).catch(e => e.message),
      await runWasmJSON(module, [], { signal: AbortSignal.abort() }).catch(e => e.name),
      performance.getEntriesByType("resource").some(r => r.name.includes("compiler.wasm"))
    ];
  });
  assert.deepEqual(result, [[2, 2], [1, 0], "Program exit code 1", "Expected JSON input.", "AbortError", false]);
});

test("embed options configure sizing, layout, interaction and safe custom links", async t => {
  const page = await openPage(t, "dist/site/repl/index.html#example=counter");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.click("#embed");
  await page.selectOption("#embed-options select", "stacked");
  await page.getByLabel("Height in pixels").fill("360");
  await page.getByLabel("Read-only editor").check();
  await page.getByLabel("Start paused").check();
  await page.getByRole("button", { name: "Copy iframe" }).click();
  await page.waitForSelector("#notice:text('Embed copied')");
  const url = await page.evaluate(async () => {
    const template = document.createElement("template");
    template.innerHTML = await navigator.clipboard.readText();
    const frame = template.content.querySelector("iframe")!;
    return [frame.src, frame.style.height];
  });
  assert.equal(url[1], "360px");
  await page.goto(url[0]);
  assert.equal(await page.locator("#source").isEditable(), false);
  assert.equal(await page.getByRole("separator").getAttribute("aria-orientation"), "horizontal");
  assert.equal(await page.locator("#status").innerText(), "paused");
  await page.click("#run");
  await page.getByRole("button", { name: "Increment" }).click();
  await page.waitForSelector(".counter__val:text('1')");
  await page.goto("https://example.test/dist/site/repl/index.html?embed&layout=output#example=counter");
  await page.waitForSelector(".counter");
  assert.equal(await page.locator("#source").isVisible(), false);
  await page.evaluate(() => { location.hash = "file=main.blood&source=namespace+demo"; });
  await page.waitForSelector("#source");
  assert.equal(await page.locator("#status").innerText(), "paused");
  await page.evaluate(() => { location.hash = "source=namespace+demo"; });
  await page.waitForSelector("#notice:text('Incomplete project link')");
});

test("script entry generation preserves user functions across files", async t => {
  const page = await openPage(t, "empty.html");
  const answer = await page.evaluate(async () => {
    const { run } = await import("/dist/index.js");
    return run("namespace demo\npub fn main() -> i64 { rb_0() }", {
      libraries: { "lib.blood": "namespace demo\npub fn rb_0() -> i64 { 42 }" }
    });
  });
  assert.equal(answer, "42");
});

test("a cache miss starts both downloads and retries an early LLVM failure", async t => {
  const page = await openPage(t, "empty.html");
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  let requests = 0;
  await page.route("**/clang.gz", route => ++requests === 1 ? route.fulfill({ status: 503 }) : route.fallback());
  const results = await page.evaluate(async () => {
    const { run } = await import("/dist/index.js");
    const fetch = window.fetch.bind(window);
    const calls: string[] = [];
    window.fetch = async (url, options) => {
      const name = String(url).split("/").pop()!;
      calls.push(name);
      const response = await fetch(url, options);
      calls.push(name + " response");
      return response;
    };
    const source = "namespace demo\npub fn main() -> i64 { 42 }";
    const error = await run(source).catch(e => e.message);
    return { calls, error, result: await run(source) };
  });
  assert.deepEqual(results.calls.slice(0, 2).sort(), ["clang.gz", "compiler.wasm.gz"]);
  assert.match(results.error, /HTTP 503/);
  assert.equal(results.result, "42");
  assert.equal(requests, 2);
  assert.deepEqual(errors, []);
});

test("reloads reuse only intact matching binaries and tolerate blocked storage", async t => {
  const page = await openPage(t, "empty.html");
  // A string command has both packaged and application-specific LLVM units.
  await page.evaluate(() => {
    window.Worker = class extends Worker {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener("message", ({ data }) => {
          if (data.compilerBytes) document.body.dataset.units = String(JSON.parse(data.value).length);
        });
      }
    };
  });
  const run = (value = 42) => page.evaluate(async n => {
    const { run } = await import("/dist/index.js");
    return run("namespace demo\npub fn main() -> str { lib.value() }", {
      libraries: { "lib.blood": `namespace lib\npub fn value() -> str { "${n}" }` }
    });
  }, value);
  assert.equal(await run(), "42");
  // Tag the saved objects to distinguish reuse from writing identical bytes.
  // Damage one entry to exercise recovery without dropping the others.
  const slots = await page.evaluate(async () => {
    const cache = await caches.open("run-blood-objects-v1");
    const keys = await cache.keys();
    await Promise.all(keys.map(async (key, i) => {
      const response = (await cache.match(key))!;
      const headers = new Headers(response.headers);
      headers.set("X-Test", "original");
      await cache.put(key, new Response(i ? response.body : "broken", { headers }));
    }));
    return keys.length;
  });
  assert.ok(slots > 2, "need distinct objects to test corruption and reuse");
  assert.ok(slots < Number(await page.getAttribute("body", "data-units")), "packaged objects skip disk writes");
  await page.reload();
  const downloads: string[] = [];
  page.on("request", req => { if (req.url().endsWith(".gz")) downloads.push(req.url()); });
  assert.equal(await run(), "42");
  assert.equal(downloads.length, 0);
  assert.equal(await run(43), "43");
  assert.equal(downloads.length, 2);
  const hits = await page.evaluate(async () => {
    const cache = await caches.open("run-blood-objects-v1");
    return (await cache.matchAll()).filter(response => response.headers.has("X-Test")).length;
  });
  assert.ok(hits > 0 && hits < slots);
  await page.evaluate(async () => {
    const cache = await caches.open("run-blood-wasm-v1");
    const [first, second] = await cache.keys();
    const headers = (await cache.match(first))!.headers;
    await cache.put(first, new Response((await cache.match(second))!.body, { headers }));
  });
  await page.reload();
  assert.equal(await run(), "42");
  assert.equal(downloads.length, 4);
  await page.reload();
  await page.evaluate(() => {
    Object.defineProperty(window, "caches", { get() { throw Error("Storage disabled"); } });
  });
  assert.equal(await run(), "42");
  assert.equal(downloads.length, 6);
});

test("browser compilation caches executable bytes and invalidates edited dependencies", async t => {
  const page = await openPage(t, "empty.html");
  let workers = 0;
  page.on("worker", () => workers++);
  const first = await page.evaluate(async () => {
    const { compile } = await import("/dist/index.js");
    const options = { libraries: { "lib.blood": "namespace lib\npub fn value() -> i64 { 42 }" } };
    const source = 'namespace demo\n// std.sys.SystemStdio\npub fn main() -> i64 { lib.value() }';
    const bytes = await compile(source, options);
    const valid = WebAssembly.validate(bytes);
    bytes.fill(0);
    const again = await compile(source, options);
    return [valid, WebAssembly.validate(again), WebAssembly.Module.exports(await WebAssembly.compile(again)).map(x => x.name)];
  });
  assert.deepEqual(first, [true, true, ["memory", "_start"]]);
  assert.equal(workers, 2);
  const values = await page.evaluate(async () => {
    const { run } = await import("/dist/index.js");
    const source = 'namespace demo\n// std.sys.SystemStdio\npub fn main() -> i64 { lib.value() }';
    const options = { libraries: { "lib.blood": "namespace lib\npub fn value() -> i64 { 42 }" } };
    const a = await run(source, options);
    options.libraries["lib.blood"] = options.libraries["lib.blood"].replace("42", "43");
    return [a, await run(source, options)];
  });
  assert.deepEqual(values, ["42", "43"]);
  assert.equal(workers, 6);
  const removed = await page.evaluate(async () => {
    const { run } = await import("/dist/index.js");
    return run("namespace demo\npub fn main() -> i64 { lib.value() }").catch(error => error.message);
  });
  assert.match(removed, /unbound_name/);
  const recovered = await page.evaluate(async () => {
    const { run } = await import("/dist/index.js");
    const source = "namespace demo\npub fn main() -> i64 { lib.value() }";
    const values = [];
    for (const n of [44, 45]) {
      const library = `namespace lib\npub fn value() -> i64 { ${n} }`;
      values.push(await run(source, { libraries: { "lib.blood": library } }));
    }
    return values;
  });
  assert.deepEqual(recovered, ["44", "45"]);
});

test("browser-built islands automatically encode derived JSON props", async t => {
  const page = await openPage(t, "empty.html");
  const score = await readFile("examples/web/score.blood", "utf8");
  const source = score.replace("Default, web.Wire", "Default, std.Json, web.Wire");
  await page.evaluate(async source => {
    const { mount } = await import("/dist/index.js");
    await mount(document.body.appendChild(document.createElement("div")), source, { props: { start: 37 } });
  }, source);
  await page.getByRole("button", { name: "+5" }).click();
  assert.equal(await page.locator(".points").innerText(), "Score: 42");
});

test("browser-built Blood Web handles input and subscriptions without replacing the input node", async t => {
  const page = await openPage(t, "empty.html");
  const source = await readFile("examples/web/field.blood", "utf8");
  const imports = await page.evaluate(async source => {
    const { compile, mount } = await import("/dist/index.js");
    const bytes = await compile(source);
    const module = await WebAssembly.compile(bytes);
    await mount(document.body.appendChild(document.createElement("div")), source);
    return WebAssembly.Module.imports(module);
  }, source);
  assert.deepEqual(imports, []);
  const input = await page.getByRole("textbox", { name: "Name" }).elementHandle({ timeout: 5000 });
  await input.fill("Ada");
  await page.waitForSelector(".greeting:text('Hello, Ada!')");
  assert.equal(await input.evaluate(el => el === document.activeElement && el.isConnected), true);
});

test("inline tags, external files and API edits share a build session and release it after idle", async t => {
  const page = await openPage(t, "empty.html");
  let workers = 0;
  page.on("worker", () => workers++);
  await page.route("**/second.blood", route => route.fulfill({ body: "namespace demo\npub fn main() -> i64 { 43 }" }));
  const result = await page.evaluate(async () => {
    const { scan, run } = await import("/dist/index.js");
    document.body.innerHTML = `
      <script type="text/blood">namespace demo\npub fn main() -> i64 { 42 }</script>
      <script type="text/blood" src="second.blood"></script>`;
    await scan();
    const source = "namespace demo\npub fn main() -> i64 { lib.value() }";
    const libraries = { "lib.blood": "namespace lib\npub fn value() -> i64 { 44 }" };
    const first = await run(source, { libraries });
    libraries["lib.blood"] = libraries["lib.blood"].replace("44", "45");
    const second = await run(source, { libraries });
    return { first, second, jspi: !!Reflect.get(WebAssembly, "Suspending") && !!Reflect.get(WebAssembly, "promising") };
  });
  assert.deepEqual(await outputs(page, 2), ["42", "43"]);
  assert.deepEqual([result.first, result.second], ["44", "45"]);
  // Four fresh commands, plus one compiler/linker pair on JSPI browsers.
  assert.equal(workers, result.jspi ? 6 : 12);
  // Wait for both idle workers to stop without depending on a precise timer tick.
  for (let i = 0; i < 80 && page.workers().length; i++) await page.waitForTimeout(100);
  assert.equal(page.workers().length, 0);
});

test("multiple tags still run without WebAssembly promise integration", async t => {
  const page = await openPage(t, "empty.html");
  let workers = 0;
  page.on("worker", () => workers++);
  await page.evaluate(async () => {
    Object.defineProperty(WebAssembly, "Suspending", { value: undefined });
    const { scan } = await import("/dist/index.js");
    document.body.innerHTML = `
      <script type="text/blood">namespace demo\npub fn main() -> i64 { 42 }</script>
      <script type="text/blood">namespace demo\npub fn main() -> i64 { 43 }</script>`;
    await scan();
  });
  assert.deepEqual(await outputs(page, 2), ["42", "43"]);
  assert.equal(workers, 6);
});

test("hidden time pauses compiler deadlines without extending command deadlines", async t => {
  const page = await openPage(t, "empty.html");
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T00:00:01Z"));
  const results = await page.evaluateHandle(async () => {
    const { compile, runWasm, preload } = await import("/dist/index.js");
    await preload();
    const module = await WebAssembly.compileStreaming(fetch("/dist/sample.wasm"));
    // Keep both jobs pending so the clock alone determines when they expire.
    let started!: () => void;
    const pending = new Promise<void>(resolve => { started = resolve; });
    window.Worker = class extends Worker { postMessage(data: { command?: boolean }) { if (!data.command) started(); } };
    const errors: string[] = [];
    void compile("namespace demo\npub fn main() -> i64 { 42 }").catch(e => errors.push("build " + e.message));
    void runWasm(module).catch(e => errors.push("command " + e.message));
    await pending;
    return errors;
  });
  const hide = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await page.clock.fastForward(10000);
  await hide(true);
  await page.clock.fastForward(90000);
  assert.deepEqual(await results.jsonValue(), ["command Blood timed out."]);
  await hide(false);
  await page.clock.fastForward(49000);
  assert.equal((await results.jsonValue()).length, 1);
  await page.clock.fastForward(1100);
  assert.deepEqual(await results.jsonValue(), ["command Blood timed out.", "build main.blood: Blood timed out."]);
});

test("ready skips hidden islands, whenMounted follows visibility, cancellation and failure", async t => {
  const page = await openPage(t, "empty.html");
  await page.evaluate(async () => {
    document.body.innerHTML = `
      <div hidden id="later"></div><div hidden id="cancel"></div>
      <script type="text/blood" data-load="visible" data-mount="#later" src="/dist/counter.wasm" data-props='{"start":7}'></script>
      <script type="text/blood" data-load="visible" data-mount="#cancel" src="/cancel.blood"></script>
      <script type="text/blood" data-wasi src="/dist/sample.wasm"></script>`;
    const api = await import("/dist/index.js");
    const mounted = api.whenMounted("#later");
    await import("/dist/auto.js");
    await window.RunBlood.ready();
    if (!document.querySelector(".blood-output")?.textContent) throw Error("Eager command did not finish");
    if (performance.getEntriesByType("resource").some(r => /counter.wasm|blood-web.js|cancel.blood/.test(r.name))) {
      throw Error("Fetched a hidden app");
    }
    const cancelled = api.whenMounted("#cancel").then(() => "mounted", error => error.name);
    document.querySelector("#cancel")!.remove();
    if (await cancelled !== "AbortError") throw Error("Detached mount was not cancelled");
    const later = document.querySelector<HTMLElement>("#later")!;
    later.hidden = false;
    const first = await mounted;
    if (first !== await window.RunBlood.whenMounted(later) || !later.textContent?.includes("7")) throw Error("Mount mismatch");
    first.unmount();
    const controller = new AbortController();
    const waiting = api.whenMounted(later, { signal: controller.signal }).then(() => "mounted", error => error.name);
    controller.abort();
    if (await waiting !== "AbortError") throw Error("Stale mount");
    const failure = api.whenMounted(later).catch(e => e);
    const error = await api.mount(later, new URL("/dist/counter.wasm", location.href), { props: { start: "bad" } }).catch(e => e);
    if (!(error instanceof Error) || await failure !== error) throw Error("Expected the same mount failure");

    const app = document.createElement("blood-app");
    app.hidden = true;
    app.dataset.load = "visible";
    app.setAttribute("src", "/dist/counter.wasm");
    document.body.append(app);
    const pending = api.whenMounted(app).catch(error => error.name);
    app.remove();
    if (await pending !== "AbortError") throw Error("Detached element was not cancelled");
    app.hidden = false;
    document.body.append(app);
    await api.whenMounted(app);
    if (!app.querySelector(".counter")) throw Error("Reconnected element did not mount");
  });
});

test("Blood Web messages stay with their mount and stop after unsubscribe or unmount", async t => {
  const page = await openPage(t, "empty.html");
  const html = await readFile("dist/site/repl/index.html", "utf8");
  const events = await page.evaluate(async html => {
    const { mount } = await import("/dist/index.js");
    history.replaceState(null, "", "/dist/site/repl/");
    const tag = new DOMParser().parseFromString(html, "text/html").querySelector('[data-mount="#editor"]')!;
    const url = new URL(tag.getAttribute("src")!, document.baseURI);
    const a = document.body.appendChild(document.createElement("div"));
    const b = document.body.appendChild(document.createElement("div"));
    const editor = await mount(a, url);
    const other = await mount(b, url);
    const events: unknown[] = [];
    const off = editor.on("run", value => events.push(value));
    other.on("run", () => events.push("crossed roots"));
    editor.send("progress", { text: "checking", running: false });
    events.push(a.querySelector("#status")!.textContent, b.querySelector("#status")!.textContent);
    const click = () => a.querySelector<HTMLButtonElement>("#run")!.click();
    click();
    await Promise.resolve();
    off();
    click();
    await Promise.resolve();
    editor.on("run", () => events.push("stale"));
    click();
    editor.unmount();
    await Promise.resolve();
    try { editor.send("progress", {}); } catch (error) { events.push((error as Error).name); }
    other.unmount();
    return events;
  }, html);
  assert.deepEqual(events, ["checking", "paused", true, "AbortError"]);
});

test("the inline example runs from one HTML file", async t => {
  const page = await openPage(t, "examples/inline/index.html");
  assert.deepEqual(await outputs(page, 1), ["42"]);
});

test("the messages example accepts JSON props and exchanges values in both directions", async t => {
  const page = await openPage(t, "examples/messages/index.html");
  await page.getByRole("button", { name: "Count: 10" }).click();
  await page.waitForSelector("output:text('JavaScript received 11')");
  await page.click("#reset");
  await page.waitForSelector("#counter button:text('Count: 0')");
  assert.equal(await page.textContent("output"), "JavaScript received 0");
});

test("whenMounted rejects scanner failures before and after ready, then recovers on rescan", async t => {
  const page = await openPage(t, "empty.html");
  await page.route("**/missing.blood", route => route.fulfill({ status: 404 }));
  await page.evaluate(async () => {
    document.body.innerHTML = `
      <script data-library type="text/blood" src="/missing.blood"></script>
      <div id="counter"></div>
      <script type="text/blood" data-mount="#counter" src="/dist/counter.wasm"></script>`;
    const { whenMounted, ready, scan } = await import("/dist/index.js");
    const errors: Error[] = [];
    document.addEventListener("blood:error", event => errors.push(event.detail));
    const wait = () => whenMounted("#counter", { signal: AbortSignal.timeout(2500) }).catch(error => error);
    const early = wait();
    await import("/dist/auto.js");
    await ready();
    if (!errors[1]?.message.includes("Missing Blood library") || await early !== errors[1] || await wait() !== errors[1]) {
      throw Error("Waiters must receive the original scanner error");
    }
    document.querySelector("[data-library]")!.remove();
    const tag = document.querySelector("script[data-mount]")!;
    tag.replaceWith(tag.cloneNode(true));
    await scan();
    const island = await whenMounted("#counter");
    island.unmount();
    const element = document.createElement("blood-app");
    const pending = whenMounted(element, { signal: AbortSignal.timeout(2500) }).catch(error => error);
    element.setAttribute("src", "http://[");
    document.body.append(element);
    if (!(await pending instanceof TypeError)) throw Error("Invalid element URL did not reject");
    element.setAttribute("src", "/dist/counter.wasm");
    await Promise.resolve(); // The attribute observer starts the new mount.
    await whenMounted(element);
    if (!element.querySelector(".counter")) throw Error("Updated element did not recover");
  });
});

test("page components can retry a failed download without blocking the guide or losing shared code", async t => {
  for (const [path, root] of [["", "#home"], ["docs/", "#navigation"], ["repl/#file=main.blood&source=hello", "#editor"]]) {
    const page = await openPage(t, "empty.html");
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/assets/blood-*.wasm", route => route.fulfill({ status: 503 }), { times: 1 });
    await page.goto("https://example.test/dist/site/" + path);
    const retry = page.getByRole("button", { name: "Retry" });
    await retry.waitFor({ timeout: 5000 });
    assert.equal(await page.locator(".blood-error").count(), 0);
    if (root === "#navigation") {
      const blocks = await page.locator("article pre").count();
      assert.ok(blocks > 0);
      assert.equal(await page.locator("article .code-bar button").count(), blocks);
      await page.locator(".demo a").first().click({ trial: true });
      assert.match((await page.locator(".demo a").first().getAttribute("href"))!, /source=/);
    }
    await retry.click();
    await page.locator(root + "[data-bw-hydrated]").waitFor({ state: "attached", timeout: 5000 });
    if (root === "#editor") {
      assert.equal(await page.inputValue("#source"), "hello");
      assert.equal(await page.isChecked("#live"), false);
    }
    if (root === "#home") await page.getByRole("button", { name: "Blood Web", exact: true }).click();
    if (root === "#navigation") await page.locator("aside [aria-current]").waitFor({ state: "attached" });
    assert.equal(await page.locator(".load-error").count(), 0);
    assert.deepEqual(errors, []);
  }
});

test("ordinary Blood Web broadcasts still reach other roots on the document", async t => {
  const page = await openPage(t, "empty.html");
  const source = `namespace shared
    @derive(Default, web.Wire)
    pub struct Props {}
    pub struct State { pub label: str }
    pub enum Msg { Click, Update(str) }
    fn init(move _p: Props) -> State { State { label: "Send" } }
    fn listen(_s: State, mut sub: web.Subs<Msg>) {
      sub.broadcast("shared") { move text => .Update(move text) }
    }
    fn on(mut s: State, move msg: Msg, mut cmds: web.Cmds<Msg>) {
      match move msg {
        .Click => cmds.broadcast("shared", "Received"),
        .Update(text) => s.label = move text
      }
    }
    fn draw(s: State, mut v: web.View<Msg>) { v.button("send", s.label, .Click) }
    pub fn app() -> web.App<State, Msg, Props> {
      web.App.from("shared", init, draw, on).listen(listen)
    }`;
  await page.evaluate(async source => {
    const { mount } = await import("/dist/index.js");
    document.body.innerHTML = '<div id="first"></div><div id="second"></div>';
    await mount("#first", source);
    await mount("#second", source);
  }, source);
  await page.click("#first button");
  await page.waitForSelector("#second button:text('Received')", { timeout: 3000 });
});
