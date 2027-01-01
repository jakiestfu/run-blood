import { isWebApp } from "../../packages/run-blood/src/entry.js";

export type FileSource = [name: string, text: string];

export function validName(name: string) {
  return /^[\p{L}\p{N} _.-]{1,200}\.blood$/iu.test(name);
}

export function detectMode([name, text]: FileSource) {
  return /(?:^|[._-])tests?\.blood$/i.test(name) ? "test" : isWebApp(text) ? "web" : "run";
}

export function checkFiles(files: FileSource[], drafts = false) {
  if (!files.length || files.length > 64) throw Error("Choose between 1 and 64 Blood files.");
  const names = new Set<string>();
  let total = 4;
  for (const [name, text] of files) {
    if (!validName(name)) throw Error("Use a .blood filename without folders or special characters.");
    if (names.has(name)) throw Error("Use a unique name for each file.");
    names.add(name);
    const size = new TextEncoder().encode(text).length;
    if (size > 65536 || text.includes("\0") || (!drafts && !text.trim())) {
      throw Error("Choose a nonempty .blood file up to 64 KiB without NUL bytes.");
    }
    total += size + 1;
  }
  if (total > 262144) throw Error("Combined Blood input exceeds 256 KiB.");
}

// Keep the single-file URL format. Additional files use matching repeated fields.
export function sharedFiles(params: URLSearchParams): FileSource[] {
  const names = params.getAll("file");
  const sources = params.getAll("source");
  if (sources.length > 1 && sources.length !== names.length) throw Error("Incomplete project link.");
  const files: FileSource[] = sources.map((text, i) => [
    sources.length === 1 && !validName(names[i] ?? "") ? "main.blood" : names[i], text
  ]);
  checkFiles(files, true);
  return files;
}

export function chooseEntry(files: FileSource[]) {
  checkFiles(files);
  const entry = files.findIndex(([name]) => /^main\.blood$/i.test(name));
  if (entry > 0) files.unshift(...files.splice(entry, 1));
  return files;
}

async function download(url: string, limit: number) {
  const response = await fetch(url, {
    credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw Error(`GitHub returned HTTP ${response.status}. Check the public URL.`);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) return text + decoder.decode();
    limit -= value.length;
    if (limit < 0) {
      await reader.cancel();
      throw Error("GitHub response exceeds the import size limit.");
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function githubFiles(link: string): Promise<FileSource[]> {
  const url = URL.parse(link);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port) {
    throw Error("Paste a public HTTPS GitHub file or Gist URL.");
  }
  const gist = url.host === "gist.github.com" && /^\/(?:[\w-]+\/)?([a-f\d]{5,64})\/?$/i.exec(url.pathname);
  if (gist) {
    const data = JSON.parse(await download("https://api.github.com/gists/" + gist[1], 1048576));
    if (data.truncated) throw Error("This Gist is too large to open.");
    const files: FileSource[] = [];
    for (const file of Object.values<{filename: string; content: string; truncated: boolean}>(data.files)) {
      if (!/\.blood$/i.test(file.filename)) continue;
      if (file.truncated || typeof file.content !== "string") throw Error("Incomplete Blood file in Gist.");
      files.push([file.filename, file.content]);
    }
    return chooseEntry(files);
  }
  const path = url.host === "github.com" ? url.pathname.replace(/^\/([\w.-]+\/[\w.-]+)\/blob\//, "/$1/")
    : url.host === "raw.githubusercontent.com" ? url.pathname : "";
  if (!/^\/[\w.-]+\/[\w.-]+\/[^/]+\/.+\.blood$/i.test(path) ||
      (url.host === "github.com" && path === url.pathname)) throw Error("Use a GitHub .blood file or Gist URL.");
  const name = decodeURIComponent(path.split("/").pop()!);
  return chooseEntry([[name, await download("https://raw.githubusercontent.com" + path, 65536)]]);
}
