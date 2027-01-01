import { loadWasmInstance, mountIsland, preloadFeatures } from "blood-web/core";
import { scopeBroadcasts } from "blood-web/host";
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
  if (!ex?.rb_props) throw Error("JSON props require @derive(std.Json, web.Wire) on Props or a compiled rb_props export.");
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

export async function mount(root: HTMLElement, source: string | URL, options: MountOptions & { signal: AbortSignal },
  compile: BloodRuntime["compile"], unmount: () => void) {
  const { signal } = options;
  const messages = scopeBroadcasts(root, "js:");
  let view: ReturnType<typeof mountIsland> | undefined;
  function dispose() {
    view?.unmount();
    messages.close();
    root.replaceChildren();
  }
  signal.addEventListener("abort", dispose, { once: true });
  const island: BloodIsland = {
    unmount,
    send(topic, data) {
      signal.throwIfAborted();
      const json = JSON.stringify(data);
      if (json === undefined) throw TypeError("Expected JSON data.");
      messages.send(topic, json);
    },
    on(topic, listener) {
      signal.throwIfAborted();
      return messages.on(topic, json => listener(JSON.parse(json)));
    }
  };

  let local: string | undefined;
  try {
    if (typeof source === "string") {
      const bytes = await compile(source, { ...options, target: "web" });
      signal.throwIfAborted();
      local = URL.createObjectURL(new Blob([bytes], { type: "application/wasm" }));
      source = new URL(local);
    }
    if (!["https:", "http:", "blob:"].includes(source.protocol)) throw Error("Expected an HTTP(S) or Blob module URL.");
    const [runtime] = await Promise.all([
      loadWasmInstance(source.href), preloadFeatures(["host", ...(options.features ?? [])].join(","))
    ]);
    signal.throwIfAborted();
    const name = options.name ?? appName(runtime) ?? (local ? "app" : source.pathname.split("/").pop()!.replace(/\.wasm$/i, ""));
    options.onProgress?.("running");
    signal.throwIfAborted();
    view = mountIsland(root, runtime, 1, name, encodeProps(runtime, options.props));
    const onError = options.onError;
    if (onError) {
      const call = runtime.call;
      runtime.call = (...args) => {
        try { return call(...args); }
        catch (error) {
          queueMicrotask(() => { if (!signal.aborted) onError(error instanceof Error ? error : Error(String(error))); });
          throw error;
        }
      };
    }
    return island;
  } catch (error) {
    if (!signal.aborted) {
      signal.removeEventListener("abort", dispose);
      dispose();
    }
    throw error;
  } finally {
    if (local) URL.revokeObjectURL(local);
  }
}
