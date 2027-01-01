import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import { webRoot } from "./engine.ts";

export async function buildWeb() {
  const read = (file: string) => readFile(join(webRoot, file), "utf8");
  const license = await read("LICENSE");
  const library = [await readFile("compiler/preview.blood", "utf8")];
  // Reuse the public View methods. VM strings here are owned, so copy the
  // option fields that the native implementation can borrow as views.
  for (const [file, prefix] of [
    ["view", "struct View<"], ["types", "struct ButtonOptions"], ["elements", "fn View.cls<"],
    ["elements", "fn View.cls_text<"], ["view", "fn View.button<"]
  ]) {
    const text = await read(`pkg/web/${file}.blood`);
    const start = text.indexOf("pub " + prefix);
    const end = text.indexOf("\n}", start);
    if (start < 0 || end < 0) throw Error("Blood Web declaration missing: " + prefix);
    library.push(text.slice(start, end + 2).replaceAll("view str", "str")
      .replace('    ViewCore.set_attr_known(mut v.core, "type", "button")', "")
      .replace("        key,", "        key: key.clone(),")
      .replace(/: o\.(class|title|label),/g, ": o.$1.clone(),"));
  }
  await build({
    entryPoints: ["src/blood-web.ts"], outfile: "dist/blood-web.js", bundle: true,
    format: "esm", target: "es2022", minify: true,
    alias: { "blood-web/core": join(webRoot, "js/blood-core.js") },
    banner: { js: "/*!\n" + license + "\n*/" },
    define: {
      WEB_LIBRARY: JSON.stringify(library.join("\n")),
      WEB_STEP: JSON.stringify(await readFile("compiler/step.blood", "utf8"))
    }
  });
}
