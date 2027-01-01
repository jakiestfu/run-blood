import type { RunOptions } from "./index.js";

export type Source = [filename: string, text: string];
type Mode = "run" | "web" | "test" | "check" | "check-web";

export function inputs(mode: Mode, source: string, options: RunOptions) {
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
