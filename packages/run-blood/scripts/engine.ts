import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { copyFile, cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { gzipSync } from "node:zlib";
import { wasi } from "../src/wasi.ts";
import { compile } from "./compiler.ts";
import { archiveURL, pinned } from "./upstream.ts";

const { revision, version, binaries } = pinned.blood;
const webRevision = pinned.web.revision;
const platforms = {
  "darwin-arm64": ["macos-arm64", "arm64-macos",
    "257b6c4cf1fa06006418c59e7c53a5ccf7d7020a8f18698ddef5550c17db3109"],
  "linux-x64": ["linux-x86_64", "x86_64-linux",
    "92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72"],
  "linux-arm64": ["linux-arm64", "arm64-linux",
    "9f80f1cf1a9fcbcd205a9ac1f0a73b3e979b1f21a91838969429a4fd6401c76d"]
};
const cache = resolve(import.meta.dirname, "../../../.cache/blood");
export const webRoot = resolve(import.meta.dirname, "../../../.cache/web", webRevision);
const bloodNotices = ["LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt"];
export const notices = [...bloodNotices, "BLOOD-WEB-LICENSE.txt"];

async function digest(...files: string[]) {
  const hash = createHash("sha256");
  for (const file of files) {
    for await (const chunk of createReadStream(file)) hash.update(chunk);
  }
  return hash.digest("hex");
}

async function archive(name: string, url: string, sha: string) {
  const file = join(cache, `${name}-${sha}.tar.gz`);
  if (existsSync(file) && await digest(file) === sha) return file;
  console.log(`Downloading ${url}`);
  const temp = file + "." + process.pid;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(600000) });
    if (!response.ok || !response.body) throw Error(`HTTP ${response.status} fetching ${url}`);
    await pipeline(response.body, createWriteStream(temp));
    if (await digest(temp) !== sha) throw Error(`Checksum mismatch for ${url}`);
    await rename(temp, file);
    return file;
  } finally {
    await rm(temp, { force: true });
  }
}

export async function extractSource(destination: string, files: string[]) {
  await mkdir(cache, { recursive: true });
  await mkdir(destination, { recursive: true });
  const path = await archive("source", archiveURL("blood", revision), pinned.blood.sha256);
  execFileSync("tar", ["-xzf", path, "-C", destination, "--strip-components=1",
    ...files.map(file => `blood-${revision}/${file}`)]);
}

export async function withToolchain<T>(files: string[], run: (work: string, blood: string, sdk: string) => Promise<T>) {
  const target = `${process.platform}-${process.arch}`;
  const platform = platforms[target as keyof typeof platforms];
  if (!platform) throw Error(`Unsupported build host ${target}. Use Apple silicon or Linux x64/arm64.`);
  const [host, sdk, wasiHash] = platform;
  const bloodHash = binaries[host];
  await mkdir(cache, { recursive: true });
  const [native, wasi] = await Promise.all([
    archive("blood", `https://github.com/anomalyco/blood/releases/download/v${version}/blood-${version}-${host}.tar.gz`, bloodHash),
    archive("wasi", `https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/wasi-sdk-35.0-${sdk}.tar.gz`, wasiHash)
  ]);

  // Blood requires its build cache outside the checkout. Use an isolated
  // workspace so the adapter never modifies the upstream archives.
  const temp = await mkdtemp(join(tmpdir(), "run-blood-"));
  try {
    const work = join(temp, "workspace");
    const tools = join(temp, "sdk");
    await extractSource(work, files);
    await mkdir(tools);
    execFileSync("tar", ["-xzf", native, "-C", temp, "blood"]);
    execFileSync("tar", ["-xzf", wasi, "-C", tools, "--strip-components=1"]);
    return await run(work, join(temp, "blood"), tools);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

// Load ordinary package sources verbatim. Nested manifests start separate packages.
async function sources(root: string, name: string): Promise<string[]> {
  const files: string[] = [];
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, "en"))) {
    const path = join(root, entry.name);
    const key = name + "/" + entry.name;
    if (entry.isDirectory()) {
      if (!existsSync(join(path, "package.blood"))) files.push(...await sources(path, key));
    } else if (entry.name.endsWith(".blood") && !/(_tests|^package)\.blood$/.test(entry.name)) {
      files.push(key, await readFile(path, "utf8"));
    }
  }
  return files;
}

// Wasm custom sections keep the compiler and its versioned inputs inseparable.
function section(name: string, data: Uint8Array) {
  let size = 1 + name.length + data.length;
  const header = [0];
  while (size >= 128) {
    header.push((size & 127) | 128);
    size >>>= 7;
  }
  return Buffer.concat([Buffer.from([...header, size, name.length]), Buffer.from(name), data]);
}

async function buildEngine(directory: string) {
  await withToolchain(["compiler", "std", "pkg", ...bloodNotices], async (work, blood, tools) => {
    await cp(join(webRoot, "pkg/web"), join(work, "web"), { recursive: true });
    await cp("../../examples/wasm", join(work, "sample"), { recursive: true });
    await cp(join(webRoot, "examples/counter"), join(work, "counter"), { recursive: true });
    await copyFile(join(webRoot, "LICENSE"), join(work, "BLOOD-WEB-LICENSE.txt"));
    console.log("Building the Blood browser compiler…");
    compile(work, blood, tools);
    const std = await sources(join(work, "std"), "std");
    const binary = await readFile(join(work, "compiler.wasm"));
    const library = await wasi({
      module: await WebAssembly.compile(binary), source: "\0" + std.join("\0"), prepare: true
    });
    const web = [...await sources(join(work, "pkg/motion"), "motion"), ...await sources(join(work, "web"), "web")];
    const wasm = Buffer.concat([binary, section("run-blood.prepared", Buffer.alloc(0)), section("run-blood.std", library),
      section("run-blood.web", Buffer.from(web.join("\0")))]);
    if (!WebAssembly.validate(wasm)) throw Error("Invalid Blood compiler");
    await mkdir(directory, { recursive: true });
    for (const file of notices) await copyFile(join(work, file), join(directory, file));
    const asset = join(directory, "compiler.wasm.gz");
    await writeFile(asset, gzipSync(wasm, { level: 9 }));
    const counter = join(directory, "counter.wasm");
    await copyFile(join(work, "counter.wasm"), counter);
    const sample = join(directory, "sample.wasm");
    await copyFile(join(work, "sample.wasm"), sample);
    await writeFile(join(directory, "sha256"), await digest(asset, counter, sample));
  });
}

export async function ensureEngine() {
  await mkdir(cache, { recursive: true });
  const web = await archive("web", archiveURL("blood-web", webRevision), pinned.web.sha256);
  await mkdir(webRoot, { recursive: true });
  execFileSync("tar", ["-xzf", web, "-C", webRoot, "--strip-components=1"]);
  const directory = join(cache, await digest("upstream.json", "scripts/upstream.ts", "scripts/engine.ts", "scripts/compiler.ts",
    "../../examples/wasm/main.blood", "../../examples/wasm/package.blood",
    "compiler/props.blood", "compiler/main.blood", "compiler/diagnostics.blood",
    "compiler/stdlib.blood", "compiler/workspace.blood", "src/wasi.ts"));
  const asset = join(directory, "compiler.wasm.gz");
  const stamp = join(directory, "sha256");
  const counter = join(directory, "counter.wasm");
  const sample = join(directory, "sample.wasm");
  if (!existsSync(sample) || !existsSync(stamp) || !existsSync(asset) || !existsSync(counter) ||
      await digest(asset, counter, sample) !== await readFile(stamp, "utf8")) {
    await buildEngine(directory);
  }
  await mkdir("dist/notices", { recursive: true });
  for (const file of notices) await copyFile(join(directory, file), "dist/notices/" + file);
  await copyFile(asset, "dist/compiler.wasm.gz");
  await copyFile(counter, "dist/counter.wasm");
  await copyFile(sample, "dist/sample.wasm");
}
