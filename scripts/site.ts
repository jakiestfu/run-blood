import { precompile } from "../packages/run-blood/dist/build.js";
import { copyFile, cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { build, type BuildOptions } from "esbuild";
import { extractSource, webRoot } from "../packages/run-blood/scripts/engine.ts";
import { pinned } from "../packages/run-blood/scripts/upstream.ts";
import { guide } from "./docs.ts";

const output = "dist/site";
const assets = ".cache/site";
const fonts = "site/vendor/landing-base/public/fonts/";
const files = ["anton.woff2", "openmono-kinky-400.woff2", "openmono-brand-700.woff2",
  "OpenMono-OFL.txt", "anton-OFL.txt"];

// Use Anomaly's own font subsets and ink filters at the same pinned revision.
await extractSource(assets, ["site/builder/main.blood", "site/public/favicon.svg",
  "editors/textmate/blood.tmLanguage.json",
  ...files.map(file => fonts + file)]);
await mkdir(output, { recursive: true });
for (const file of files) await copyFile(assets + "/" + fonts + file, output + "/" + file);
await copyFile(assets + "/site/public/favicon.svg", output + "/favicon.svg");
await copyFile("dist/notices/LICENSE", output + "/ANOMALY-LICENSE.txt");
await copyFile("LICENSE", output + "/LICENSE");
for (const file of ["auto.js", "index.js", "compiler.wasm.gz", "clang.gz", "blood.js", "blood-web.js", "highlight.js", "counter.wasm", "sample.wasm"]) {
  await copyFile("dist/" + file, output + "/" + file);
}
await cp("dist/notices", output + "/notices", { recursive: true });
await copyFile(webRoot + "/examples/counter/counter.blood", output + "/counter.blood");
await copyFile("site/main.blood", output + "/main.blood");
await copyFile("examples/web/score.blood", output + "/score.blood");
await copyFile("dist/notices/BLOOD-WEB-LICENSE.txt", output + "/BLOOD-WEB-LICENSE.txt");
await copyFile("site/style.css", output + "/style.css");
// Keep the editable sources and copied examples intact. The homepage runs their Wasm.
const programs: string[] = [];
for (const filename of ["site/inline.blood", "site/main.blood", "examples/web/score.blood"]) {
  const { bytes, fileName } = await precompile(await readFile(filename, "utf8"), { filename });
  await writeFile(output + "/" + fileName, bytes);
  programs.push(fileName);
}

const builder = await readFile(assets + "/site/builder/main.blood", "utf8");
const filters = builder.match(/^priv const SITE_INK_SVG: str = (.+)$/m);
if (!filters) throw Error("Upstream ink filters missing");
await copyFile("docs/assets/run-blood.svg", output + "/run-blood.svg");
const grammar = assets + "/editors/textmate/blood.tmLanguage.json";
await build({
  entryPoints: ["site/repl/highlight.ts"], outfile: output + "/repl/highlight.js",
  bundle: true, minify: true, target: "es2022",
  define: { BLOOD_GRAMMAR: await readFile(grammar, "utf8") }
});
for (const [path, script] of [["", "site"], ["repl/", "repl"], ["docs/", "docs"]]) {
  await mkdir(output + "/" + path, { recursive: true });
  let html = await readFile("site/" + path + "index.html", "utf8");
  if (script === "repl") html = html.replace("<!-- BLOOD_VERSION -->", pinned.blood.version);
  if (script === "docs") {
    const { article, links } = await guide(grammar);
    html = html.replace("<!-- LINKS -->", () => links).replace("<!-- GUIDE -->", () => article);
    await copyFile("site/docs/style.css", output + "/docs/style.css");
  }
  await writeFile(output + "/" + path + "index.html", html.replace("<!-- INK_FILTERS -->", JSON.parse(filters[1])));
  const webExample: BuildOptions = script === "repl" ? {
    banner: { js: "/*!\n" + await readFile(output + "/BLOOD-WEB-LICENSE.txt", "utf8") + "\n*/" },
    define: {
      COUNTER_SOURCE: JSON.stringify(await readFile(output + "/counter.blood", "utf8")),
      SCORE_SOURCE: JSON.stringify(await readFile("examples/web/score.blood", "utf8"))
    }
  } : script === "site" ? {
    define: { PROGRAMS: JSON.stringify(programs), FILE_SOURCE: JSON.stringify(await readFile("site/main.blood", "utf8")) }
  } : {};
  await build({ ...webExample, entryPoints: ["site/" + path + "main.ts"], bundle: true, outfile: output + "/" + path + script + ".js" });
}
