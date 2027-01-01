type Bytes = Uint8Array<ArrayBuffer>;

export async function digest(bytes: Bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}

// Final programs use content keys. Each LLVM unit has one slot per target,
// replaced on an edit. Never use an object without matching its full input.
export async function lookup(input: string, slot?: string) {
  const limit = slot ? 256 * 1024 : 1024 * 1024;
  try {
    const key = await digest(new TextEncoder().encode(input));
    const url = new URL("/.run-blood/" + (slot ?? key), location.origin);
    const cache = await caches.open(slot ? "run-blood-objects-v1" : "run-blood-wasm-v1");
    const response = await cache.match(url);
    if (response?.headers.get("X-Input") === key) {
      const missing = response.headers.get("X-Blood-Import");
      if (!slot && missing) return { missing };
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length <= limit && await digest(bytes) === response.headers.get("X-Wasm-SHA256")
          && (slot || WebAssembly.validate(bytes))) return { bytes };
    }
    return {
      async save(value: Bytes | string) {
        if (value.length > limit) return;
        try {
          const entry = typeof value === "string"
            ? new Response(null, { headers: { "X-Input": key, "X-Blood-Import": value } })
            : new Response(value, {
              headers: { "Content-Type": "application/wasm", "X-Input": key, "X-Wasm-SHA256": await digest(value) }
            });
          await cache.put(url, entry);
          if (slot) return;
          const keys = await cache.keys();
          await Promise.all(keys.slice(0, -16).map(key => cache.delete(key)));
        } catch { /* Quota and storage errors never invalidate a successful build. */ }
      }
    };
  } catch { /* Storage may be disabled or unavailable outside a secure context. */ }
}
