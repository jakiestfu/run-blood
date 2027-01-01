import { loadWasmInstance, mountIsland, preloadFeatures } from "blood-web/core";
import type { BloodIsland, BloodRuntime, MountOptions } from "./index.js";

type Runtime = Awaited<ReturnType<typeof loadWasmInstance>>;

// App.name is part of Blood Web's OPEN message. A file may be renamed freely.
function appName({ ex }: Runtime) {
  if (!ex?.rb_name) return;
  const capacity = 4096;
  const ptr = ex.blood_alloc(capacity, 16) >>> 0;
  try {
    const length = Number(ex.rb_name(ptr, capacity));
    if (!length || length > capacity) throw Error("Invalid Blood Web app name.");
    return new TextDecoder().decode(new Uint8Array(ex.memory.buffer, ptr, length));
  } finally {
    ex.blood_free(ptr, capacity);
  }
}

// The island knows its own Props schema. Let Blood decode the JSON and
// Blood Web encode the versioned wire bytes inside the same Wasm instance.
function encodeProps(runtime: Runtime, props: MountOptions["props"]) {
  if (props === undefined || props instanceof Uint8Array) return props;
  const ex = runtime.ex;
  if (!ex?.rb_props) throw Error("JSON props require a compiled island exporting rb_props.");
  const input = new TextEncoder().encode(JSON.stringify(props));
  const capacity = 65536;
  if (input.length > capacity) throw Error("JSON props exceed 64 KiB.");
  const size = input.length + capacity;
  const ptr = ex.blood_alloc(size, 16) >>> 0;
  try {
    new Uint8Array(ex.memory.buffer, ptr, input.length).set(input);
    const out = ptr + input.length;
    const count = Number(ex.rb_props(ptr, input.length, out, capacity));
    if (!count || count > capacity) throw Error("Island rejected props. Check field types and the 64 KiB wire limit.");
    return new Uint8Array(ex.memory.buffer, out, count).slice();
  } finally {
    ex.blood_free(ptr, size);
  }
}

const mounted = new WeakMap<HTMLElement, BloodIsland>();

export async function mount(root: HTMLElement, source: string | URL, options: MountOptions, compile: BloodRuntime["compile"]) {
  if (!(root instanceof HTMLElement) || root.matches("html, head, body, script, style") || root.querySelector("script")) {
    throw Error("Choose a dedicated Blood Web mount element.");
  }
  const { signal } = options;
  mounted.get(root)?.unmount();
  let closed = false;
  let view: BloodIsland | undefined;
  const island = {
    unmount() {
      if (closed) return;
      closed = true;
      signal?.removeEventListener("abort", island.unmount);
      view?.unmount();
      mounted.delete(root);
      root.replaceChildren();
    }
  };
  mounted.set(root, island);
  signal?.addEventListener("abort", island.unmount, { once: true });

  function checkOpen() {
    signal?.throwIfAborted();
    if (closed) throw new DOMException("Island unmounted.", "AbortError");
  }

  let local: string | undefined;
  try {
    if (typeof source === "string") {
      const bytes = await compile(source, { ...options, target: "web" });
      checkOpen();
      local = URL.createObjectURL(new Blob([bytes], { type: "application/wasm" }));
      source = new URL(local);
    }
    if (!["https:", "http:", "blob:"].includes(source.protocol)) throw Error("Expected an HTTP(S) or Blob module URL.");
    const [runtime] = await Promise.all([
      loadWasmInstance(source.href), preloadFeatures(options.features?.join(",") ?? "")
    ]);
    checkOpen();
    const name = options.name ?? appName(runtime) ?? (local ? "app" : source.pathname.split("/").pop()!.replace(/\.wasm$/i, ""));
    options.onProgress?.("running");
    checkOpen();
    view = mountIsland(root, runtime, 1, name, encodeProps(runtime, options.props));
    const onError = options.onError;
    if (onError) {
      const call = runtime.call;
      runtime.call = (...args) => {
        try { return call(...args); }
        catch (error) {
          queueMicrotask(() => { if (!closed) onError(error instanceof Error ? error : Error(String(error))); });
          throw error;
        }
      };
    }
    return island;
  } catch (error) {
    island.unmount();
    throw error;
  } finally {
    if (local) URL.revokeObjectURL(local);
  }
}
