import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { openPage, outputs } from "./browser.ts";

test("homepage runs unedited examples without downloading the compiler and links to their source", async t => {
  const page = await openPage(t, "dist/site/index.html");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.locator("#run").waitFor();
  assert.ok(await page.locator("#run").evaluate(button => {
    const bar = button.parentElement!.getBoundingClientRect();
    const run = button.getBoundingClientRect();
    return run.top - bar.top === 8 && bar.bottom - run.bottom === 8 && bar.right - run.right === 8;
  }));
  assert.equal(await page.locator("#prebuilt").count(), 0);
  assert.equal(await page.locator("footer .credit").innerText(), "Built with run-blood");
  assert.doesNotMatch(await page.locator("footer").innerText(), /unofficial/);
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
    await page.waitForSelector('.output:is([status^="done"], [status="running"])');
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
  const [component, ...programs] = await assets();
  assert.match(component, /^\/dist\/site\/assets\/blood-[a-f0-9]+\.wasm$/);
  assert.equal(programs.length, 3);
  assert.ok(programs.every(path => path.endsWith(".wasm")));
});

test("the homepage loads Blood's ink effect only on background presses with motion enabled", async t => {
  const page = await openPage(t, "dist/site/index.html");
  await page.waitForSelector("#home[data-ready]");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.mouse.click(20, 20);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.click("#source");
  assert.equal(await page.locator("#ink canvas").count(), 0);
  await page.mouse.click(20, 20);
  await page.waitForSelector("#ink canvas");
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource")
    .some(resource => resource.name.endsWith(".gz"))), false);
});

test("homepage file tabs show real editable source and copy only the active file", async t => {
  const page = await openPage(t, "dist/site/index.html");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const source = page.locator("#source");
  const initial = await source.inputValue();
  assert.ok(initial.includes('  <script type="text/blood">\n    namespace math\n    pub fn main() -> i64 { 6 * 7 }\n  </script>\n</body>'));
  await page.locator(".editor .syntax span").first().waitFor({ state: "attached" });
  await source.fill(initial.replace("6 * 7", "6 * 9"));
  assert.match(await page.innerText("#cost"), /44 MiB/);
  await source.press("Control+Enter");
  await page.waitForSelector("#output:text('54')");
  await page.click("#restore");
  assert.equal(await source.inputValue(), initial);
  assert.match(await page.innerText("#cost"), /Build with Vite or Node/);
  const url = page.url();
  for (const [example, name, file] of [
    ["External file", "main.blood", "apps/site/home/examples/main.blood"],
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
    await page.waitForSelector('.output:is([status^="done"], [status="running"])');
    assert.match((await page.textContent("#output"))!, name === "score.blood" ? /Score: 21/ : /Edited from main/);
    const output = await page.textContent("#output");
    await html.click();
    assert.equal(await page.textContent("#output"), output);
    assert.ok((await source.inputValue()).includes('src="./' + name + '"'));
    await tab.click();
    assert.equal(await source.inputValue(), edited);
    const link = new URL(await page.locator("#edit").evaluate((a: HTMLAnchorElement) => a.href));
    assert.equal(new URLSearchParams(link.hash.slice(1)).get("source"), edited);
    await page.click("#restore");
    assert.equal(await source.inputValue(), text);
  }
  await page.getByRole("button", { name: "External file", exact: true }).click();
  await page.getByRole("tab", { name: "main.blood" }).click();
  await source.fill('namespace broken\npub fn main() -> i64 { "wrong" }');
  await page.getByRole("tab", { name: "index.html" }).click();
  await page.click("#run");
  await page.click("#output button");
  assert.equal(await page.getByRole("tab", { name: "main.blood" }).getAttribute("aria-selected"), "true");
  assert.equal(await page.locator("#source").evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd)), '"wrong"');
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test("blood-repl shares runtime options and isolates projects and styles without frames", async t => {
  const page = await openPage(t, "empty.html");
  const requests: string[] = [];
  page.on("request", r => requests.push(r.url()));
  await page.addStyleTag({ content: "button,textarea { display:none!important }" });
  await page.evaluate(async () => {
    const el = document.createElement("blood-repl");
    el.id = "project";
    el.files = {
      "main.blood": "namespace app\npub fn main() -> i64 { calc.answer() }",
      "calc.blood": "namespace calc\npub fn answer() -> i64 { 42 }"
    };
    const demo = document.createElement("blood-repl");
    demo.id = "demo";
    demo.setAttribute("readonly", "");
    demo.source = "namespace other\npub fn main() -> i64 { 17 }";
    document.body.append(el, demo);
    await import("/dist/repl.js");
  });
  const project = page.locator("#project");
  const demo = page.locator("#demo");
  assert.equal(await page.locator("iframe").count(), 0);
  await project.locator(".syntax span").first().waitFor({ state: "attached" });
  assert.equal(await project.locator("#source").isEditable(), true);
  assert.equal(await demo.locator("#source").isEditable(), false);
  assert.equal(requests.some(url => url.endsWith(".gz")), false);
  assert.equal(await page.evaluate(() => "RunBlood" in window), false);
  await project.getByRole("button", { name: "Run" }).click();
  await project.locator("#output:text('42')").waitFor();
  assert.equal(await demo.locator("#output").innerText(), "");
  assert.equal(await project.getByRole("tab").count(), 2);
  const result = await page.evaluate(async () => {
    const el = document.querySelector("blood-repl")!;
    const phases: string[] = [];
    el.source = "namespace app\npub fn main() -> i64 { lib.answer() }";
    el.options = { libraries: { "lib.blood": "namespace lib\npub fn answer() -> i64 { 22 }" }, onProgress: phase => phases.push(phase) };
    const value = await el.run({ filename: "custom.blood" });
    const signal = AbortSignal.abort();
    const cancelled = await el.run({ signal }).then(() => false, error => error.name === "AbortError");
    return [value, phases.at(-1), cancelled, el.running];
  });
  assert.deepEqual(result, ["22", "running", true, false]);
  await page.evaluate(() => {
    const el = document.querySelector("blood-repl")!;
    el.source = 'namespace app\npub fn main() -> str { "A & B # </script>" }';
  });
  assert.match(await project.locator("#source").inputValue(), /A & B # <\/script>/);
  assert.equal(await project.locator("#output").innerText(), "");
  assert.ok(requests.every(url => url.startsWith("https://example.test/")));
});

test("homepage reserves the editor before either module or Blood Web arrives", async t => {
  const page = await openPage(t, "empty.html");
  for (const width of [390, 1200]) {
    await page.setViewportSize({ width, height: 840 });
    let release!: () => void;
    const stalled = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/repl.js", async route => { await stalled; await route.fallback(); });
    const position = () => page.evaluate(() => ["blood-repl", "footer"].map(selector => {
      const { y, height } = document.querySelector(selector)!.getBoundingClientRect();
      return [y, height];
    }).flat());
    await page.goto("https://example.test/dist/site/", { waitUntil: "commit" });
    await page.waitForSelector("blood-repl:not(:defined)");
    await page.evaluate(() => document.fonts.ready);
    const before = await position();
    assert.ok(before[1] > 300);
    release();
    await page.waitForSelector("#home[data-ready]");
    await page.waitForSelector(".syntax span");
    const after = await position();
    assert.ok(after.every((n, i) => Math.abs(before[i] - n) < 2), JSON.stringify({ before, after }));
    await page.unroute("**/repl.js");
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
    await input.fill("  RunWasm  ");
    await results.first().waitFor();
    assert.equal(await results.first().textContent(), "Run a precompiled command");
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
  await page.click("#settings");
  assert.equal(await page.inputValue("#value"), "lib.blood");
  await page.fill("#value", "math");
  await page.check("#entry");
  await page.click("#editor dialog [type=submit]");
  assert.equal(await page.textContent("#tabs [data-entry]"), "math.blood");
  await page.getByRole("tab", { name: "math.blood" }).press("ArrowRight");
  assert.equal(await page.locator("#filename").textContent(), "demo.blood");
  assert.equal(await page.inputValue("#source"), "hello");
  await page.click("#settings");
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

test("repl examples, editing, tests, sharing, HTML export and download", async t => {
  const page = await openPage(t, "dist/site/repl/index.html");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const waitFor = (part: string) => page.locator("#output").filter({ hasText: part }).waitFor();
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
  await page.reload({ waitUntil: "commit" });
  await waitFor("Review this shared source");
  assert.equal(await page.isChecked("#live"), false);
  assert.equal(await page.inputValue("#source"), edited);
  await page.keyboard.press("Control+Enter");
  await waitFor("1 passed, 1 failed");

  await page.route("https://example.test/copied", route => route.fulfill({ contentType: "text/html", body: html }));
  await page.goto("https://example.test/copied");
  assert.match((await outputs(page, 1))[0], /FAIL  math.doubles.*assertion_failed/);
});

test("repl opens local files paused, selects diagnostic ranges, stops and reruns", async t => {
  const page = await openPage(t, "dist/site/repl/index.html");
  await page.locator("#output").filter({ hasText: "Hello from Blood!" }).waitFor();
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
    [(el.getRootNode() as ShadowRoot).activeElement === el, el.value.slice(el.selectionStart, el.selectionEnd), el.scrollTop > 0]);
  assert.deepEqual(selection, [true, '"érr"', true]);
  await page.fill("#source", source.replace('"érr"', "42"));
  assert.equal(await page.locator("#output button").count(), 0);
  await page.evaluate(() => {
    const button = document.querySelector<HTMLButtonElement>("#run")!;
    button.click();
    if (!button.textContent.includes("stop")) throw Error("No Stop button");
    button.click();
  });
  assert.equal(await page.locator(".output [role=status]").textContent(), "stopped");
  await page.click("#run");
  await page.locator("#output").filter({ hasText: /^42$/ }).waitFor();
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
    element.dispatchEvent(new DragEvent("drop", { dataTransfer, cancelable: true, bubbles: true, composed: true }));
  });
  await page.waitForSelector("#filename:text('drop.blood')");
  assert.equal(await page.inputValue("#mode"), "run");
  assert.equal(await page.isChecked("#live"), false);
  assert.match(await page.locator("#output").innerText(), /Review this local file/);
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

  await page.route("https://example.test/embedded", route => route.fulfill({ contentType: "text/html", body: html }));
  await page.goto("https://example.test/embedded");
  await page.getByRole("button", { name: "Increment" }).click();
  await page.waitForSelector(".counter__val:text('9')");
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
    await page.focus("#source");
    assert.equal(await page.locator(".editor").evaluate(el => getComputedStyle(el).boxShadow), "none");
    await divider.hover();
    assert.ok(await divider.evaluate(el => {
      const style = getComputedStyle(el);
      return style.borderWidth === "0px" && getComputedStyle(el, "::after").backgroundColor === "rgb(220, 31, 58)";
    }));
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
  await page.waitForSelector(".editor .syntax span:text('fn')");
  await page.uncheck("#live");
  const main = "namespace app\npub fn main() -> i64 { math.add(20, 22) }";
  const math = "namespace math\npub fn add(a: i64, b: i64) -> i64 { a + b }";
  await page.fill("#source", main);
  await page.click("#add");
  await page.fill("#value", "math");
  await page.click("dialog [type=submit]");
  await page.fill("#source", math);
  await page.waitForFunction(() => document.querySelector("blood-repl")!.shadowRoot!.querySelector(".editor .syntax")!.textContent ===
    document.querySelector("blood-repl")!.shadowRoot!.querySelector<HTMLTextAreaElement>("#source")!.value + "\n");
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
  assert.equal(await page.locator("#source").evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd)), '"wrong"');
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
  assert.equal(await page.locator(".output [role=status]").textContent(), "paused");
  await page.click("#run");
  await page.getByRole("button", { name: "Increment" }).click();
  await page.waitForSelector(".counter__val:text('1')");
  await page.goto("https://example.test/dist/site/repl/index.html?embed&layout=output#example=counter");
  await page.waitForSelector(".counter");
  assert.equal(await page.locator("#source").isVisible(), false);
  await page.evaluate(() => { location.hash = "file=main.blood&source=namespace+demo"; });
  await page.waitForSelector("#source");
  assert.equal(await page.locator(".output [role=status]").textContent(), "paused");
  await page.evaluate(() => { location.hash = "source=namespace+demo"; });
  await page.waitForSelector("#notice:text('Incomplete project link')");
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
    editor.send("running", true);
    events.push(a.querySelector("#run")!.textContent, b.querySelector("#run")!.textContent);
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
    try { editor.send("running", false); } catch (error) { events.push((error as Error).name); }
    other.unmount();
    return events;
  }, html);
  assert.deepEqual(events, ["stop", "run", false, "AbortError"]);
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

test("blood-repl forwards web options, signals and aborts a mounted island on removal", async t => {
  const page = await openPage(t, "empty.html");
  const source = (await readFile("examples/web/score.blood", "utf8")).replace("Default, web.Wire", "Default, std.Json, web.Wire");
  await page.evaluate(async source => {
    await import("/dist/repl.js");
    const repl = document.createElement("blood-repl");
    repl.options = { props: { start: 37 }, load: "visible" };
    repl.source = source;
    document.body.append(repl);
    await repl.run();
  }, source);
  await page.getByRole("button", { name: "+5" }).click();
  assert.equal(await page.locator(".points").innerText(), "Score: 42");
  assert.equal(await page.evaluate(() => {
    const repl = document.querySelector("blood-repl")!;
    repl.remove();
    return !repl.running && !repl.shadowRoot!.querySelector(".points");
  }), true);
});

test("blood-repl scrolls overflowing tabs, fades only hidden edges, and supports wrapping", async t => {
  const page = await openPage(t, "empty.html");
  await page.evaluate(async () => {
    await import("/dist/repl.js");
    const el = document.createElement("blood-repl");
    el.style.width = "320px";
    el.files = Object.fromEntries(Array.from({ length: 7 }, (_, i) => ["example_" + i + ".blood", String(i)]));
    document.body.append(el);
  });
  const tabs = page.locator("#tabs");
  assert.equal(await tabs.evaluate(el => el.scrollWidth > el.clientWidth && el.scrollLeft === 0), true);
  const mask = () => tabs.evaluate(el => getComputedStyle(el).maskImage);
  assert.match(await mask(), /100%/);
  await page.getByRole("tab").first().press("End");
  assert.equal(await page.inputValue("#source"), "6");
  assert.ok(await tabs.evaluate(el => Math.abs(el.scrollWidth - el.clientWidth - el.scrollLeft) < 2));
  assert.doesNotMatch(await mask(), /100%/);
  assert.notEqual(await mask(), "none");
  assert.equal(await tabs.evaluate(el => {
    const active = el.querySelector('[aria-selected=true]')!;
    return el.parentElement!.getBoundingClientRect().bottom === active.getBoundingClientRect().bottom;
  }), true);
  await page.evaluate(() => { document.querySelector("blood-repl")!.tabOverflow = "wrap"; });
  assert.equal(await mask(), "none");
  assert.ok(await tabs.evaluate(el => el.scrollWidth === el.clientWidth && el.clientHeight > 80));
});

test("REPL header borders, select chevrons and component export work at desktop and mobile widths", async t => {
  const page = await openPage(t, "dist/site/repl/#file=main.blood&source=source%20%3C%2Fscript%3E%20%26");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  for (const width of [1200, 320]) {
    await page.setViewportSize({ width, height: 740 });
    assert.ok(await page.locator("header select").evaluateAll(selects => selects.length >= 2 && selects.every(el => {
      const css = getComputedStyle(el);
      return css.appearance === "none" && css.backgroundSize === "12px 12px" && parseInt(css.paddingRight) >= 28;
    })));
    if (width > 768) assert.ok(await page.locator(".controls").evaluate(el =>
      el.clientHeight === el.parentElement!.clientHeight && getComputedStyle(el).borderLeftWidth === "1px"));
  }
  await page.click("#embed");
  await page.getByRole("button", { name: "Copy component" }).click();
  await page.waitForSelector("#notice:text('Embed copied')");
  const html = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(html.includes("<blood-repl") && !html.includes("<iframe"));
  await page.route("https://example.test/article", r => r.fulfill({ contentType: "text/html", body: "<!doctype html><body>" + html }));
  await page.goto("https://example.test/article");
  assert.equal(await page.inputValue("#source"), "source </script> &");
  assert.equal(await page.locator("#output").innerText(), "");
  assert.equal(await page.locator("iframe").count(), 0);
});

test("blood-repl accepts a plain example map or labeled programs without executing on selection", async t => {
  const page = await openPage(t, "empty.html");
  await page.setViewportSize({ width: 320, height: 660 });
  await page.evaluate(async () => {
    const el = document.createElement("blood-repl");
    el.examples = {
      "Hello, Blood": "namespace hello\npub fn main() -> i64 { 42 }",
      "Score bonus": "namespace score\npub fn main() -> i64 { 20 }"
    };
    document.body.append(el);
    await import("/dist/repl.js");
  });
  const picker = page.getByRole("combobox", { name: "Example" });
  assert.equal(await picker.inputValue(), "Hello, Blood");
  assert.match(await page.inputValue("#source"), /42/);
  await picker.selectOption("Score bonus");
  assert.match(await page.inputValue("#source"), /20/);
  assert.equal(await page.evaluate(() => document.querySelector("blood-repl")!.example), "Score bonus");
  assert.ok(await page.locator("blood-repl header").evaluate(el => {
    const bar = el.getBoundingClientRect();
    const run = el.querySelector("button")!.getBoundingClientRect();
    return el.scrollWidth <= el.clientWidth && run.top - bar.top === 10 &&
      bar.bottom - run.bottom === 10 && bar.right - run.right === 10;
  }));
  await page.evaluate(() => {
    const el = document.querySelector("blood-repl")!;
    el.examples = {
      hello: "namespace hello\npub fn main() -> i64 { 42 }",
      checks: { label: "Unit checks", filename: "suite.blood", mode: "test", source: 'namespace checks\ntest "pass" { assert true }' }
    };
    el.example = "checks";
  });
  assert.equal(await picker.inputValue(), "checks");
  assert.equal(await page.locator("#filename").innerText(), "suite.blood");
  assert.equal(await page.locator("#mode").inputValue(), "test");
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").some(r => r.name.endsWith(".gz"))), false);
  await page.getByRole("button", { name: "Run" }).click();
  await page.locator("#output:text('1 passed')").waitFor();
  await picker.selectOption("hello");
  assert.equal(await page.locator("#output").textContent(), "");
  assert.equal(await page.locator("#mode").inputValue(), "run");
  await page.evaluate(() => { document.querySelector("blood-repl")!.examples = {}; });
  assert.equal(await picker.isVisible(), false);
});
