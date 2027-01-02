import { writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import type { Plugin } from "vite";

const base = "https://jakiestfu.github.io/run-blood/";
const viewport = { width: 1200, height: 630 };
const pages = [
  {
    path: "", label: "",
    title: "Run Blood in the browser",
    description: "The easiest way to run Blood in the browser. Write Blood in HTML, try Blood Web, or compile to WebAssembly ahead of time with Vite or Node."
  },
  {
    path: "docs/", label: "Docs",
    title: "Run Blood docs | Script tags, JavaScript API and Vite",
    description: "Learn how to load .blood files, mount a Blood Web app, embed the REPL and build WebAssembly ahead of time with run-blood."
  },
  {
    path: "repl/", label: "REPL",
    title: "Blood REPL | Run Blood in the browser",
    description: "Write and run Blood in an online editor. Try Blood Web examples, run tests and share a multi-file project with a link."
  }
];

export const inputs = pages.map(page => page.path + "index.html");

export const metadata: Plugin = {
  name: "site-metadata",
  transformIndexHtml(_, { filename }) {
    const file = relative(process.cwd(), filename);
    const page = pages.find(({ path }) => path + "index.html" === file);
    if (!page) throw Error("Missing site metadata for " + filename);
    const { title, description, label, path } = page;
    const url = base + path;
    const image = url + "og.jpg";
    const alt = `Run Blood${label && " " + label}. Write Blood in HTML. Compile in the browser or ahead of time.`;
    const og = {
      type: "website", site_name: "Run Blood", url, title, description, image,
      "image:type": "image/jpeg", "image:width": String(viewport.width),
      "image:height": String(viewport.height), "image:alt": alt
    };
    const names = {
      description, robots: "max-image-preview:large", "twitter:card": "summary_large_image",
      "twitter:title": title, "twitter:description": description, "twitter:image": image, "twitter:image:alt": alt
    };
    return [
      { tag: "title", children: title },
      { tag: "link", attrs: { rel: "canonical", href: url } },
      ...Object.entries(og).map(([key, content]) => ({ tag: "meta", attrs: { property: "og:" + key, content } })),
      ...Object.entries(names).map(([name, content]) => ({ tag: "meta", attrs: { name, content } }))
    ].map(tag => ({ ...tag, injectTo: "head" as const }));
  },
  async writeBundle({ dir }) {
    if (!dir) return;
    const urls = pages.map(({ path }) => `  <url><loc>${base + path}</loc></url>`).join("\n");
    await writeFile(join(dir, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`);
    await renderCards(dir);
  }
};

// Render the built homepage with its own wordmark, fonts, ink filters and copy.
// Only local assets are served. The editor and compiler never start.
async function renderCards(dir: string) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  try {
    const page = await browser.newPage({ viewport });
    await page.route("**/*", route => {
      const url = route.request().url();
      if (!url.startsWith(base) || route.request().resourceType() === "script") return route.abort();
      return route.fulfill({ path: join(dir, url.slice(base.length) || "index.html") });
    });
    await page.goto(base);
    await page.addStyleTag({ content: `
      body { font-size: 34px; line-height: 1.55; }
      main { width: 1030px; gap: 42px; }
      .lead { text-wrap: balance; }
      main > :not(h1, .lead), .lead br { display: none; }
      h1 { height: 108px; align-items: center; gap: 40px; font-size: 44px; }
      h1::after { content: attr(data-label); }
    ` });
    const heading = page.locator("h1");
    await page.evaluate(async () => {
      await document.querySelector<HTMLImageElement>("h1 img")!.decode();
      await document.fonts.ready;
      if (!document.querySelector(".lead")?.textContent?.trim() || [...document.fonts].some(f => f.status === "error")) {
        throw Error("Missing homepage copy or fonts for the share image");
      }
    });
    for (const { path, label } of pages) {
      await heading.evaluate((h1, text) => h1.setAttribute("data-label", text), label);
      await page.screenshot({ path: join(dir, path, "og.jpg"), quality: 94 });
    }
  } finally {
    await browser.close();
  }
}
