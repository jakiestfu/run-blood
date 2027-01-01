import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { archiveURL, pinned, type Pins } from "../packages/run-blood/scripts/upstream.ts";

type Asset = { name: string; digest?: string };
type Release = { tag_name: string; assets: Asset[] };
const stable = /^v(\d+\.\d+\.\d+)$/;

function api<T>(path: string): T {
  return JSON.parse(execFileSync("gh", ["api", "repos/anomalyco/" + path], { encoding: "utf8" }));
}

function revision(repo: string, ref: string) {
  const { sha } = api<{ sha: string }>(`${repo}/commits/${ref}`);
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error("Expected a full commit SHA.");
  return sha;
}

async function checksum(repo: "blood" | "blood-web", sha: string) {
  const response = await fetch(archiveURL(repo, sha), { signal: AbortSignal.timeout(180000) });
  if (!response.ok || !response.body) throw Error(`${repo} archive returned HTTP ${response.status}`);
  const hash = createHash("sha256");
  for await (const chunk of response.body) hash.update(chunk);
  return hash.digest("hex");
}

export function compilerPins(release: Release) {
  const version = stable.exec(release.tag_name)?.[1];
  if (!version) throw Error("Expected a stable Blood release.");
  const binaries: Record<string, string> = {};
  for (const host of Object.keys(pinned.blood.binaries)) {
    const name = `blood-${version}-${host}.tar.gz`;
    const sha = release.assets.find(a => a.name === name)?.digest?.match(/^sha256:([a-f0-9]{64})$/)?.[1];
    if (!sha) throw Error("Missing GitHub SHA-256 for " + name);
    binaries[host] = sha;
  }
  return { version, binaries };
}

export function toolchain(workspace: string) {
  const version = /^\s*toolchain:\s*"(\d+\.\d+\.\d+)"/m.exec(workspace)?.[1];
  if (!version) throw Error("Could not determine Blood Web's required compiler.");
  return version;
}

async function latest(): Promise<Pins> {
  const release = api<Release>("blood/releases/latest");
  const compiler = compilerPins(release);
  const blood = revision("blood", release.tag_name);
  // Blood Web currently has no release tags. Follow its default branch
  // until it publishes a stable tag, then prefer tagged versions.
  const tags = api<{ name: string }[]>("blood-web/tags?per_page=100");
  const ref = tags.find(t => stable.test(t.name))?.name ?? "HEAD";
  const web = revision("blood-web", ref);
  const { content } = api<{ content: string }>("blood-web/contents/workspace.blood?ref=" + web);
  const required = toolchain(Buffer.from(content, "base64").toString());
  const [sourceHash, webHash] = await Promise.all([
    blood === pinned.blood.revision ? pinned.blood.sha256 : checksum("blood", blood),
    web === pinned.web.revision ? pinned.web.sha256 : checksum("blood-web", web)
  ]);
  return {
    blood: { version: compiler.version, revision: blood, sha256: sourceHash, binaries: compiler.binaries },
    web: { revision: web, toolchain: required, sha256: webHash }
  };
}

export function comparison(current: Pins, candidate: Pins) {
  const rows = [{ name: "baseline", pins: current }];
  const blood = current.blood.revision !== candidate.blood.revision;
  const web = current.web.revision !== candidate.web.revision;
  if (blood && web) {
    rows.push({ name: "Blood only", pins: { ...current, blood: candidate.blood } });
    rows.push({ name: "Web only", pins: { ...current, web: candidate.web } });
  }
  if (blood || web) rows.push({ name: "candidate", pins: candidate });
  return rows.map(({ name, pins }) => ({
    name, pins, matched: pins.blood.version === pins.web.toolchain,
    label: `${name} · Blood ${pins.blood.version} · Web ${pins.web.revision.slice(0, 8)} (needs ${pins.web.toolchain})`
  }));
}

if (import.meta.main) {
  const candidate = await latest();
  const include = comparison(pinned, candidate);
  const key = createHash("sha256").update(JSON.stringify(include)).digest("hex");
  console.log(JSON.stringify({ key, include }, null, 2));
  if (process.env.GITHUB_OUTPUT) {
    const outputs = { key, matrix: JSON.stringify({ include }), candidate: JSON.stringify(candidate),
      update: include.length > 1 && include.at(-1)!.matched };
    for (const [k, v] of Object.entries(outputs)) appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
  }
}
