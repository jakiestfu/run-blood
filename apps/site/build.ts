import { precompile } from "run-blood/build";
import { copyFile, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build, type BuildOptions } from "esbuild";
import { extractSource, webRoot } from "../../packages/run-blood/scripts/engine.ts";
import { pinned } from "../../packages/run-blood/scripts/upstream.ts";
import { guide } from "./guide.ts";

process.chdir(import.meta.dirname);
const output = "../../dist/site";
const assets = "../../.cache/site";
const runtime = "../../packages/run-blood/dist";
const fonts = "site/vendor/landing-base/public/fonts/";
const files = ["anton.woff2", "openmono-kinky-400.woff2", "openmono-brand-700.woff2",
  "OpenMono-OFL.txt", "anton-OFL.txt"];
const score = "../../examples/web/score.blood";

// Use Anomaly's own font subsets and ink filters at the same pinned revision.
await extractSource(assets, ["site/builder/main.blood", "site/public/favicon.svg",
  "editors/textmate/blood.tmLanguage.json",
  ...files.map(file => fonts + file)]);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of files) await copyFile(assets + "/" + fonts + file, output + "/" + file);
await copyFile(assets + "/site/public/favicon.svg", output + "/favicon.svg");
await copyFile(runtime + "/notices/LICENSE", output + "/ANOMALY-LICENSE.txt");
await copyFile("../../LICENSE", output + "/LICENSE");
for (const file of ["auto.js", "index.js", "compiler.wasm.gz", "clang.gz", "blood.js", "blood-web.js", "highlight.js", "counter.wasm", "sample.wasm"]) {
  await copyFile(runtime + "/" + file, output + "/" + file);
}
await cp(runtime + "/notices", output + "/notices", { recursive: true });
await copyFile(webRoot + "/examples/counter/counter.blood", output + "/counter.blood");
await copyFile("main.blood", output + "/main.blood");
await copyFile(score, output + "/score.blood");
await copyFile(runtime + "/notices/BLOOD-WEB-LICENSE.txt", output + "/BLOOD-WEB-LICENSE.txt");
await copyFile("style.css", output + "/style.css");
await copyFile("search.css", output + "/search.css");
await copyFile("../../docs/assets/run-blood.svg", output + "/run-blood.svg");

async function compile(filename: string, extra = "") {
  const source = await readFile(filename, "utf8");
  const { bytes, fileName } = await precompile(source + extra, { filename });
  await writeFile(output + "/" + fileName, bytes);
  return fileName;
}

// Use the same source for both paths in the homepage demo.
const programs = [await compile("inline.blood"), await compile("main.blood"), await compile(score)];
const builder = await readFile(assets + "/site/builder/main.blood", "utf8");
const filters = builder.match(/^priv const SITE_INK_SVG: str = (.+)$/m);
if (!filters) throw Error("Upstream ink filters missing");
const grammar = assets + "/editors/textmate/blood.tmLanguage.json";
const { article, links, sections } = await guide(grammar);
const encoder = await readFile("../../packages/run-blood/compiler/props.blood", "utf8");
const search = await compile("search.blood", "\n" + encoder);
await build({
  entryPoints: ["search.ts"], outfile: output + "/search.js", format: "esm", minify: true,
  define: { SEARCH_WASM: JSON.stringify(search), SECTIONS: JSON.stringify(sections) }
});
await build({
  entryPoints: ["repl/highlight.ts"], outfile: output + "/repl/highlight.js",
  bundle: true, minify: true, target: "es2022",
  define: { BLOOD_GRAMMAR: await readFile(grammar, "utf8") }
});
for (const [path, script] of [["", "site"], ["repl/", "repl"], ["docs/", "docs"]]) {
  await mkdir(output + "/" + path, { recursive: true });
  let html = await readFile(path + "index.html", "utf8");
  if (script === "repl") html = html.replace("<!-- BLOOD_VERSION -->", pinned.blood.version);
  if (script === "docs") {
    html = html.replace("<!-- LINKS -->", () => links).replace("<!-- GUIDE -->", () => article);
    await copyFile("docs/style.css", output + "/docs/style.css");
  }
  await writeFile(output + "/" + path + "index.html", html.replace("<!-- INK_FILTERS -->", JSON.parse(filters[1])));
  const options: BuildOptions = script === "repl" ? {
    banner: { js: "/*!\n" + await readFile(output + "/BLOOD-WEB-LICENSE.txt", "utf8") + "\n*/" },
    define: {
      COUNTER_SOURCE: JSON.stringify(await readFile(output + "/counter.blood", "utf8")),
      SCORE_SOURCE: JSON.stringify(await readFile(score, "utf8"))
    }
  } : script === "site" ? {
    define: { PROGRAMS: JSON.stringify(programs), FILE_SOURCE: JSON.stringify(await readFile("main.blood", "utf8")) }
  } : {};
  await build({ ...options, entryPoints: [path + "main.ts"], bundle: true, outfile: output + "/" + path + script + ".js" });
}
