import { hexToBytes, loadWasmInstance, mountIsland, preloadFeatures } from "blood-web/core";
import type { BloodIsland, MountOptions } from "./index.js";

declare const WEB_LIBRARY: string;
declare const WEB_STEP: string;
interface Session {
  send(event?: number): Promise<string>;
  close(): void;
}
type Prepare = (entry: string, libraries: Record<string, string>) => Promise<Session>;

// The preview calls app() directly. Native-only derives and the final FFI
// wrapper aren't needed. Preserve line numbers for compiler diagnostics.
function previewSource(source: string) {
  const blank = (s: string) => s.replace(/[^\r\n]/g, " ");
  return source
    .replace(/^[ \t]*@derive\(([^()\r\n]+)\)/gm, (line, list: string) =>
      list.split(",").every(name => ["Eq", "Show", "Default", "Copy", "web.Wire"].includes(name.trim()))
        ? blank(line) : line)
    .replace(/^[ \t]*@export\("bw_call"\)\s+pub fn bw_call\([^{}]*\)\s*->\s*u64\s*\{[^{}]*\}/gm, blank)
    + "\n" + WEB_STEP;
}

// The island knows its own Props schema. Let Blood decode the JSON and
// Blood Web encode the versioned wire bytes inside the same Wasm instance.
function encodeProps(runtime: Awaited<ReturnType<typeof loadWasmInstance>>, props: MountOptions["props"]) {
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

export async function mount(root: HTMLElement, source: string | URL, options: MountOptions, prepare: Prepare) {
  if (!(root instanceof HTMLElement) || root.matches("html, head, body, script, style") || root.querySelector("script")) {
    throw Error("Choose a dedicated Blood Web mount element.");
  }
  const { signal } = options;
  mounted.get(root)?.unmount();
  let closed = false;
  let session: Session | undefined;
  let view: BloodIsland | undefined;
  const island = {
    unmount() {
      if (closed) return;
      closed = true;
      signal?.removeEventListener("abort", island.unmount);
      session?.close();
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

  let queue = Promise.resolve();
  function draw(frame: string) {
    const patch = hexToBytes(frame);
    const focused = root.contains(document.activeElement)
      ? document.activeElement?.getAttribute("data-key") : null;
    view?.unmount();
    root.replaceChildren();
    view = mountIsland(root, {
      call(op, _id, input) {
        if (op === 3) return patch; // COMMIT
        if (op === 2 && input[0] === 1 && input[5] === 1) { // DOM click
          const index = new DataView(input.buffer, input.byteOffset).getUint32(6, true);
          queue = queue.then(async () => {
            if (closed || !session) return;
            const next = await session.send(index);
            if (!closed) draw(next);
          }).catch(error => {
            if (closed) return;
            island.unmount();
            if (options.onError) options.onError(error);
            else root.textContent = String(error);
          });
        }
        return new Uint8Array();
      }
    }, 1, "preview");
    if (focused) root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  try {
    if (source instanceof URL) {
      if (!["https:", "http:", "blob:"].includes(source.protocol)) throw Error("Expected an HTTP(S) or Blob module URL.");
      const [runtime] = await Promise.all([
        loadWasmInstance(source.href), preloadFeatures(options.features?.join(",") ?? "")
      ]);
      checkOpen();
      const name = options.name ?? source.pathname.split("/").pop()!.replace(/\.wasm$/i, "");
      view = mountIsland(root, runtime, 1, name, encodeProps(runtime, options.props));
    } else {
      if (options.props || options.features) throw Error("Blood Web props and features require a compiled island URL.");
      const vm = await prepare(previewSource(source), { ...options.libraries, "blood-web.blood": WEB_LIBRARY });
      if (closed) vm.close();
      checkOpen();
      session = vm;
      const first = await session.send();
      checkOpen();
      draw(first);
    }
    return island;
  } catch (error) {
    island.unmount();
    throw error;
  }
}
