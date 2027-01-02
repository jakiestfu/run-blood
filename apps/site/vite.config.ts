import { copyFile, cp, mkdir, readFile, rm } from "node:fs/promises";
import tailwind from "@tailwindcss/vite";
import { defineConfig } from "vite";
import blood from "run-blood/vite";
import { extractSource, webRoot } from "../../packages/run-blood/scripts/engine.ts";
import { pinned } from "../../packages/run-blood/scripts/upstream.ts";
import { guide } from "./docs/guide.ts";

const cache = "../../.cache/site";
const publicDir = cache + "/public";
const runtime = "../../packages/run-blood/dist";
const fonts = "site/vendor/landing-base/public/fonts/";
const files = ["anton.woff2", "openmono-kinky-400.woff2", "openmono-brand-700.woff2", "OpenMono-OFL.txt", "anton-OFL.txt"];
const score = "../../examples/web/score.blood";
const text = (path: string) => readFile(path, "utf8");

async function assets() {
  await extractSource(cache, ["site/builder/main.blood", "site/app/ex_hero_ink.blood", "site/public/favicon.svg",
    "editors/textmate/blood.tmLanguage.json", ...files.map(file => fonts + file)]);
  await rm(publicDir, { recursive: true, force: true });
  await mkdir(publicDir, { recursive: true });
  const copy = (path: string, name: string) => copyFile(path, publicDir + "/" + name);
  for (const file of files) await copy(cache + "/" + fonts + file, file);
  await copy(cache + "/site/public/favicon.svg", "favicon.svg");
  await copy("../../docs/assets/run-blood.svg", "run-blood.svg");
  await copy("../../LICENSE", "LICENSE");
  await copy(runtime + "/notices/LICENSE", "ANOMALY-LICENSE.txt");
  await copy(runtime + "/notices/BLOOD-WEB-LICENSE.txt", "BLOOD-WEB-LICENSE.txt");
  await cp(runtime + "/notices", publicDir + "/notices", { recursive: true });
  // Keep the documented, self-hosted URLs for the loader and examples.
  for (const file of ["auto.js", "index.js", "repl.js", "compiler.wasm.gz", "clang.gz", "blood.js", "blood-web.js",
    "highlight.js", "counter.wasm", "sample.wasm"]) await copy(runtime + "/" + file, file);
  await copy(webRoot + "/examples/counter/counter.blood", "counter.blood");
  await copy("home/examples/main.blood", "main.blood");
  await copy(score, "score.blood");
}

export default defineConfig(async ({ isPreview, command }) => {
  const build = { outDir: "../../dist/site", emptyOutDir: true,
    rolldownOptions: { input: ["index.html", "docs/index.html", "repl/index.html"] } };
  if (isPreview) return { build };
  await assets();
  const grammar = cache + "/editors/textmate/blood.tmLanguage.json";
  const { article, links, sections } = await guide(grammar);
  const builder = await text(cache + "/site/builder/main.blood");
  const filters = builder.match(/^priv const SITE_INK_SVG: str = (.+)$/m);
  if (!filters) throw Error("Upstream ink filters missing");
  const ink = JSON.parse(filters[1]);
  // Keep Blood's ink simulation, shader and draw routine. Skip the measurements
  // for the rest of its masthead and use our pinned Blood Web GPU API.
  const field = (await text(cache + "/site/app/ex_hero_ink.blood"))
    .replace(/pub fn hero_measure_apply[\s\S]*?(?=pub fn hero_draw_gpu)/, "")
    .replace(/web\.GpuBuf\b/, "web.GpuBuffer")
    .replace("view_of(), true, true)", "view_of(), web.TextureOptions { repeat: true })")
    .replace("view_of(), true, false)", "view_of())");
  const navigation = { sections: sections.map(({ id, title, level }) => ({ id, title, level })) };
  function page(html: string) {
    return html.replace("<!-- INK_FILTERS -->", () => ink)
      .replace("<!-- LINKS -->", () => links).replace("<!-- GUIDE -->", () => article)
      .replace("<!-- BLOOD_VERSION -->", pinned.blood.version)
      .replace("{{navigation}}", () =>
        JSON.stringify(navigation).replaceAll("&", "&amp;").replaceAll("'", "&#39;"));
  }
  return {
    base: "./", publicDir, build,
    resolve: { alias: { "blood-web/gpu": webRoot + "/js/blood-gpu.js" } },
    plugins: [
      // Fill page props before run-blood/vite reads the source tags.
      { name: "site-html", enforce: "pre",
        transform(source: string, id: string) {
          if (id.endsWith("/ink.blood")) return source.replace("namespace bl_app", () => field);
          if (command === "build" && id.endsWith(".html")) return page(source);
        },
        transformIndexHtml: command === "serve" ? { order: "pre", handler: page } : undefined
      },
      blood({ compiler: true }), tailwind()
    ],
    define: {
      SECTIONS: JSON.stringify(sections),
      COUNTER_SOURCE: JSON.stringify(await text(publicDir + "/counter.blood"))
    }
  };
});
