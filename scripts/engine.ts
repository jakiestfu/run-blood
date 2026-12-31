import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { gzipSync } from "node:zlib";
import { compile } from "./compiler.ts";

// Blood v0.0.28. The compiler's internal APIs and the bootstrap tool must agree.
const revision = "c3b7430d145ebedb7248e0b92a86780d14c8c211";
const source = {
  url: `https://codeload.github.com/anomalyco/blood/tar.gz/${revision}`,
  sha: "b5b87eea7f4be87bf54194b66977b2acbd07c45679f7fc3d77572fec9adc9804"
};
const platforms = {
  "darwin-arm64": ["macos-arm64", "arm64-macos",
    "67037f4b13d6e8eacfd9f320dac2a02f9f6fe393263bed06d02ba281db2d9ee1",
    "257b6c4cf1fa06006418c59e7c53a5ccf7d7020a8f18698ddef5550c17db3109"],
  "linux-x64": ["linux-x86_64", "x86_64-linux",
    "6722f48ec0407017595c0539682077132385607710f1657e3766884a6483365b",
    "92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72"],
  "linux-arm64": ["linux-arm64", "arm64-linux",
    "657610f36a2c0b04148a651f2f1308f58ef304e11f2991a4b7e0ad2207db1bce",
    "9f80f1cf1a9fcbcd205a9ac1f0a73b3e979b1f21a91838969429a4fd6401c76d"]
};
const cache = resolve(".cache/blood");
export const notices = ["LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt"];

async function digest(file: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

export async function archive(name: string, url: string, sha: string) {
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
  const path = await archive("source", source.url, source.sha);
  execFileSync("tar", ["-xzf", path, "-C", destination, "--strip-components=1",
    ...files.map(file => `blood-${revision}/${file}`)]);
}

export async function toolchain() {
  const target = `${process.platform}-${process.arch}`;
  const platform = platforms[target as keyof typeof platforms];
  if (!platform) throw Error(`Unsupported build host ${target}. Use Apple silicon or Linux x64/arm64.`);
  const [host, sdk, bloodHash, wasiHash] = platform;
  const [native, wasi] = await Promise.all([
    archive("blood", `https://github.com/anomalyco/blood/releases/download/v0.0.28/blood-0.0.28-${host}.tar.gz`, bloodHash),
    archive("wasi", `https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/wasi-sdk-35.0-${sdk}.tar.gz`, wasiHash)
  ]);

  return { native, wasi };
}

async function buildEngine(directory: string) {
  const { native, wasi } = await toolchain();
  // Blood requires its build cache outside the checkout. Use an isolated
  // workspace so the adapter never modifies the upstream archives.
  const temp = await mkdtemp(join(tmpdir(), "blood-script-"));
  try {
    const work = join(temp, "workspace");
    const tools = join(temp, "sdk");
    await extractSource(work, ["compiler", "std", "pkg", ...notices]);
    await mkdir(tools);
    execFileSync("tar", ["-xzf", native, "-C", temp, "blood"]);
    execFileSync("tar", ["-xzf", wasi, "-C", tools, "--strip-components=1"]);
    console.log("Building the Blood evaluator for wasm32-wasip1…");
    compile(work, join(temp, "blood"), tools);
    const wasm = await readFile(join(work, "compiler.wasm"));
    if (!WebAssembly.validate(wasm)) throw Error("Invalid Blood evaluator");
    await mkdir(directory, { recursive: true });
    for (const file of notices) await copyFile(join(work, file), join(directory, file));
    const asset = join(directory, "compiler.wasm.gz");
    await writeFile(asset, gzipSync(wasm, { level: 9 }));
    await writeFile(join(directory, "sha256"), await digest(asset));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export async function ensureEngine() {
  await mkdir(cache, { recursive: true });
  const hash = createHash("sha256");
  for (const input of ["scripts/engine.ts", "scripts/compiler.ts", "compiler/main.blood",
    "compiler/evaluate.blood", "compiler/console.blood", "compiler/decimal.blood", "compiler/library.blood", "compiler/workspace.blood"]) {
    hash.update(await readFile(input));
  }
  const directory = join(cache, hash.digest("hex"));
  const asset = join(directory, "compiler.wasm.gz");
  const stamp = join(directory, "sha256");
  if (!existsSync(stamp) || !existsSync(asset) || await digest(asset) !== await readFile(stamp, "utf8")) {
    await buildEngine(directory);
  }
  await mkdir("dist/notices", { recursive: true });
  for (const file of notices) await copyFile(join(directory, file), "dist/notices/" + file);
  await copyFile(asset, "dist/compiler.wasm.gz");
}
