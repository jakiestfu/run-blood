// YoWASP resolves its Wasm modules and sysroot relative to its own module.
// A Blob worker has no base URL. Serve those requests from one local archive.
declare const OFFSETS: Record<string, [number, number]>;
let archive: Blob;
export function setArchive(data: Blob) { archive = data; }

async function resource(url: URL) {
  const [start, end] = OFFSETS[url.pathname];
  const body = archive.slice(start, end);
  return new Response(body, { headers: {
    "Content-Type": url.pathname.endsWith(".wasm") ? "application/wasm" : "application/octet-stream",
    "Content-Length": String(body.size)
  } });
}
export { resource as "globalThis.fetch" };
