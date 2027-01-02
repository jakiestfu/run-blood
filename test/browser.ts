import { after, before, type TestContext } from "node:test";
import { chromium, type Browser, type Page } from "playwright";

export let browser: Browser;
before(async () => {
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
});
after(() => browser?.close());

// Serve real build artifacts in Chromium without a listening socket or a CDN.
export async function openPage(t: TestContext, path: string) {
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

export async function outputs(page: Page, count: number) {
  await page.waitForFunction(n => document.querySelectorAll(".blood-output").length === n, count);
  // Wait behind the automatic scan, independent of the progress label.
  await page.evaluate(() => window.RunBlood?.scan());
  return page.locator(".blood-output").allTextContents();
}
