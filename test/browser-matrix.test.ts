import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, devices, firefox, webkit, type BrowserContextOptions } from "playwright";

const matrix: [string, typeof chromium, BrowserContextOptions?][] = [
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit],
  ["Pixel 7 (Chromium emulation)", chromium, devices["Pixel 7"]],
  ["iPhone 15 (WebKit emulation)", webkit, devices["iPhone 15"]]
];

for (const [name, engine, device] of process.env.BLOOD_BROWSER_MATRIX ? matrix : matrix.slice(0, 1)) {
  test(name + " runs source, hydrates SSR, fetches and restores saved data", async t => {
    const browser = await engine.launch({ channel: engine === chromium ? process.env.PLAYWRIGHT_CHANNEL : undefined });
    t.after(() => browser.close());
    const page = await browser.newPage(device);
    if (process.env.BLOOD_TEST_NO_JSPI === "1") {
      await page.addInitScript(() => Object.defineProperty(WebAssembly, "Suspending", { value: undefined }));
    }
    page.setDefaultTimeout(120000);
    let workers = 0;
    page.on("worker", () => workers++);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    let requests = 0;
    let release!: () => void;
    const ready = new Promise<void>(resolve => { release = resolve; });
    await page.route("https://example.test/**", async route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/dist/counter.wasm") await ready;
      if (url.pathname === "/message.txt") {
        requests++;
        if (requests === 3) return route.abort();
        return route.fulfill({ status: requests === 1 ? 200 : 503, body: "Hello from Blood" });
      }
      return route.fulfill({ path: url.pathname.slice(1) });
    });
    await page.goto("https://example.test/test/fixtures/browser.html", { waitUntil: "domcontentloaded" });
    const jspi = await page.evaluate(() => typeof Reflect.get(WebAssembly, "Suspending") === "function" &&
      typeof Reflect.get(WebAssembly, "promising") === "function");
    t.diagnostic(engine.name() + " " + browser.version() + " JSPI " + jspi);

    // Capture the server's nodes before letting Blood Web load the island.
    const value = await page.locator(".counter__val").elementHandle();
    const button = await page.getByRole("button", { name: "Increment" }).elementHandle();
    assert.equal(await value.innerText(), "7");
    release();
    await page.waitForSelector("#counter[data-bw-hydrated]");
    assert.equal(await button.evaluate(node => node.isConnected), true);
    if (device) await button.tap();
    else await button.click();
    await page.waitForSelector(".counter__val:text-is('8')");
    assert.equal(await value.innerText(), "8");

    await page.waitForSelector("#inbox[data-bw-hydrated], .blood-error");
    assert.deepEqual(await page.locator(".blood-error").allTextContents(), []);
    assert.deepEqual(await page.locator(".blood-output").allTextContents(), ["42", "48"]);
    // Two isolated commands and one Web build. Only the commands share a target.
    assert.equal(workers, jspi ? 6 : 8);
    const send = async (label: string, message: string) => {
      const control = page.getByRole("button", { name: label });
      if (device) await control.tap();
      else await control.click();
      await page.waitForFunction(text => document.querySelector(".message")?.textContent === text, message, { timeout: 10000 });
    };
    await send("Recall", "Nothing saved");
    await send("Load", "Hello from Blood");
    assert.equal(await page.evaluate(() => localStorage.getItem("inbox")), "Hello from Blood");
    await send("Load", "HTTP 503");
    await send("Load", "Network error");
    await send("Recall", "Hello from Blood");
    assert.equal(requests, 3);
    // A mismatch should replace stale markup and attach exactly one handler.
    const remounted = await page.evaluate(async () => {
      const root = document.body.appendChild(document.createElement("div"));
      const stale = root.appendChild(document.createElement("em"));
      stale.textContent = "outdated";
      const island = await window.RunBlood.mount(root, new URL("/dist/counter.wasm", location.href));
      root.querySelector<HTMLButtonElement>('[aria-label="Increment"]')!.click();
      const replaced = !stale.isConnected;
      const count = root.querySelector(".counter__val")?.textContent;
      island.unmount();
      return [replaced, count, root.childNodes.length];
    });
    assert.deepEqual(remounted, [true, "1", 0]);
    assert.deepEqual(errors, []);
  });
}
