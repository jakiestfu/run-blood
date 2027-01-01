import { codeOnly } from "./entry.js";
import type { RunOptions } from "./index.js";

export type Source = [filename: string, text: string];
type Mode = "run" | "web" | "test" | "check" | "check-web";

function inputs(mode: Mode, source: string, options: RunOptions) {
  const files: Source[] = [[options.filename ?? "main.blood", source], ...Object.entries(options.libraries ?? {})];
  if (files.length > 64) throw Error("Use at most 64 Blood files.");
  const encoder = new TextEncoder();
  let size = mode.length;
  for (const [name, text] of files) {
    const length = typeof text === "string" && text.length <= 65536 ? encoder.encode(text).length : Infinity;
    if (length > 65536 || !text.trim() || text.includes("\0")) {
      throw Error(`${name}: expected nonempty Blood source of at most 64 KiB without NUL bytes.`);
    }
    size += 1 + length;
  }
  if (size > 262144) throw Error("Combined Blood input exceeds 256 KiB.");
  return { files, input: [mode, ...files.map(([, text]) => text)].join("\0") };
}

// Blood spans count UTF-8 bytes, while the DOM indexes UTF-16 strings.
export function diagnostic(message: string, files: Source[]) {
  const match = /^@src\/(\d+)\.blood:(\d+):(\d+) (.*)$/s.exec(message);
  const file = match && files[Number(match[1])];
  if (!match || !file) {
    const reason = message.replace(/src\/(\d+)\.blood/g, (path, id) => files[Number(id)]?.[0] ?? path);
    return { message: reason, formatted: files[0][0] + ": " + reason };
  }
  const [name, text] = file;
  const bytes = new TextEncoder().encode(text);
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  const start = Number(match[2]);
  const prefix = decoder.decode(bytes.subarray(0, start));
  const line = prefix.split("\n").length;
  const before = prefix.slice(prefix.lastIndexOf("\n") + 1);
  const source = text.slice(prefix.length - before.length).split(/\r?\n/, 1)[0];
  const range = decoder.decode(bytes.subarray(start, Number(match[3])));
  const span = range.split(/\r?\n/, 1)[0];
  const column = Array.from(before).length + 1;
  const indent = before.replace(/[^\t]/gu, " ");
  const caret = "^".repeat(Math.max(1, Array.from(span).length));
  const heading = `${name}:${line}:${column}\n${match[4]}\n`;
  return {
    message: match[4],
    formatted: `${heading}${source}\n${indent}${caret}`,
    location: { filename: name, line, column, start: prefix.length, end: prefix.length + range.length },
    highlight: { start: heading.length + before.length, length: span.length }
  };
}

// Calls point at the namespace. Type and constant spans include the member.
export function dependency(issue: string, files: Source[]) {
  const match = /^(?:@src\/\d+\.blood:\d+:\d+ )?rejected unbound_name at (\d+)\.\.\d+: ([a-z_]\w*(?:\.\w+)*)(?: |$)/.exec(issue);
  if (!match) return;
  const [, offset, name] = match;
  const qualified = files.some(([, text]) => {
    const tail = new TextDecoder().decode(new TextEncoder().encode(text).subarray(Number(offset)));
    return tail.startsWith(name + ".");
  });
  const ns = qualified ? name : name.split(".").slice(0, -1).join(".");
  if (!ns || /^(std|web|motion)(\.|$)/.test(ns)) return;
  if (files.some(([, text]) => namespace(text) === ns)) return;
  return ns;
}

function namespace(text: string) {
  return /^\s*namespace\s+([\w.]+)/m.exec(codeOnly(text))?.[1];
}

// Ask Blood which namespace is missing. Never guess imports from method calls.
export async function withImports<T extends string | Uint8Array>(
  mode: Mode, source: string, options: RunOptions,
  read: ((path: string) => Promise<string>) | undefined,
  attempt: (batch: ReturnType<typeof inputs>) => Promise<T | { missing: string }>
) {
  const libraries = { ...options.libraries };
  for (;;) {
    const batch = inputs(mode, source, { ...options, libraries });
    const result = await attempt(batch).catch(error => {
      const missing = read && error instanceof Error && error.cause instanceof Error && dependency(error.cause.message, batch.files);
      if (!missing) throw error;
      return { missing };
    });
    let ns: string | undefined;
    if (typeof result === "object" && "missing" in result) ns = result.missing;
    else {
      if (read && mode.startsWith("check") && typeof result === "string") {
        for (const issue of JSON.parse(result)) {
          ns = dependency(issue, batch.files);
          if (ns) break;
        }
      }
      if (!ns) return { files: batch.files, value: result };
    }
    if (!read || !/^[a-z_]\w*(?:\.\w+)*$/.test(ns)) throw Error("Invalid Blood namespace.");
    const path = "./" + ns.replaceAll(".", "/") + ".blood";
    if (batch.files.length >= 64) throw Error("Use at most 64 Blood files.");
    if (Object.hasOwn(libraries, path)) throw Error(`${path} must declare namespace ${ns}.`);
    const text = await read(path);
    if (namespace(text) !== ns) throw Error(`${path} must declare namespace ${ns}.`);
    libraries[path] = text;
  }
}
