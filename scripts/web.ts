import { execFileSync } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { archive, extractSource, toolchain } from "./engine.ts";

// Last Blood Web revision before the toolchain bump to 0.0.29.
const revision = "e0bcb2ca9cf91076653179434d17bd2b7ecc718e";
const root = resolve(".cache/web", revision);

export async function buildWeb() {
  const path = await archive("web", `https://codeload.github.com/anomalyco/blood-web/tar.gz/${revision}`,
    "69f16f9bf0b55a53cc3504d4e40dea4adf1e39131df12e59c755a8a6ab58f0c1");
  await mkdir(root, { recursive: true });
  execFileSync("tar", ["-xzf", path, "-C", root, "--strip-components=1"]);
  const read = (file: string) => readFile(join(root, file), "utf8");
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
      .replace("        key,", "        key: key.clone(),")
      .replace(/: o\.(class|title|label),/g, ": o.$1.clone(),"));
  }
  await build({
    entryPoints: ["src/blood-web.ts"], outfile: "dist/blood-web.js", bundle: true,
    format: "esm", target: "es2022", minify: true,
    alias: { "blood-web/core": join(root, "js/blood-core.js") },
    banner: { js: "/*!\n" + license + "\n*/" },
    define: {
      WEB_LIBRARY: JSON.stringify(library.join("\n")),
      WEB_STEP: JSON.stringify(await readFile("compiler/step.blood", "utf8"))
    }
  });
}

// Build the official example offline from the two verified archives. Its only
// framework dependency, web, needs the motion package from the Blood checkout.
export async function buildCounter(output: string) {
  const counter = "examples/counter/counter.blood";
  await copyFile(join(root, counter), join(output, "counter.blood"));
  await copyFile(join(root, "LICENSE"), join(output, "BLOOD-WEB-LICENSE.txt"));
  const temp = await mkdtemp(join(tmpdir(), "blood-web-"));
  try {
    const { native, wasi } = await toolchain();
    const sdk = join(temp, "sdk");
    const work = join(temp, "workspace");
    await mkdir(sdk);
    execFileSync("tar", ["-xzf", native, "-C", temp, "blood"]);
    execFileSync("tar", ["-xzf", wasi, "-C", sdk, "--strip-components=1"]);
    await extractSource(work, ["std", "pkg/motion"]);
    await cp(join(root, "examples/counter"), join(work, "counter"), { recursive: true });
    await cp(join(root, "pkg/web"), join(work, "web"), { recursive: true });
    await writeFile(join(work, "workspace.blood"), 'Workspace { members: ["std", "pkg/motion", "web", "counter"] }\n');
    await writeFile(join(work, "web/package.blood"),
      'Package { name: "web", src: ".", caps: [], deps: [Dep { name: "motion" }] }\n');
    execFileSync(join(temp, "blood"), ["build", "counter.bw_call", "--offline", "--emit", "cdylib",
      "--target", "wasm32-unknown-unknown", "--opt", "z", "--lto", "full", "-o", "counter.wasm"], {
      cwd: work, stdio: "inherit", env: {
        ...process.env, BLOOD_TOOLCHAIN: "local", BLOOD_TOOLCHAIN_AUTO: "0", BLOOD_JOBS: "4",
        BLOOD_CACHE_DIR: join(temp, "cache"), BLOOD_CC: join(sdk, "bin/clang"), BLOOD_WASM_LD: join(sdk, "bin/wasm-ld")
      }
    });
    await copyFile(join(work, "counter.wasm"), join(output, "counter.wasm"));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
