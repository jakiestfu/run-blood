import { digest } from "./cache.js";

// YoWASP resolves its Wasm modules and sysroot relative to its own module.
// A Blob worker has no base URL. Serve those requests from one local archive.
declare const OFFSETS: Record<string, [number, number, string?]>;
let archive: Blob;
export function setArchive(data: Blob) { archive = data; }

// Objects travel in the LLVM archive. A stale or damaged entry is a normal miss.
export async function bundled(input: string) {
  if (!crypto.subtle) return;
  const entry = OFFSETS[await digest(new TextEncoder().encode(input))];
  if (!entry) return;
  const [start, end, hash] = entry;
  const bytes = new Uint8Array(await archive.slice(start, end).arrayBuffer());
  if (await digest(bytes) === hash) return bytes;
}

async function resource(url: URL) {
  const [start, end] = OFFSETS[url.pathname];
  const body = archive.slice(start, end);
  return new Response(body, { headers: {
    "Content-Type": url.pathname.endsWith(".wasm") ? "application/wasm" : "application/octet-stream",
    "Content-Length": String(body.size)
  } });
}
export { resource as "globalThis.fetch" };
