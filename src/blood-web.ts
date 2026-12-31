import { loadWasmInstance, mountIsland } from "blood-web/core";
import type { BloodIsland, MountOptions } from "./index.js";

declare const WEB_LIBRARY: string;
declare const WEB_STEP: string;
interface Session {
  send(event?: number): Promise<string>;
  close(): void;
}
type Prepare = (entry: string, libraries: Record<string, string>) => Promise<Session>;

// Translate the VM's limited View operations to Blood Web's BWOP v4 format.
// Only fixed attributes and inert elements are exposed to preview source.
// In particular, never forward arbitrary HTML or raw opcodes from the VM.
function frame(json: string) {
  const tokens: string[] = JSON.parse(json);
  if (!Array.isArray(tokens) || tokens.some(token => typeof token !== "string")) throw Error("Invalid web view.");
  const ops: number[] = [];
  const stack = [0];
  let cursor = 0, nodes = 0, handlers = 0, count = 0, strings = "";
  function read() {
    if (cursor >= tokens.length) throw Error("Incomplete web view.");
    return tokens[cursor++];
  }
  function op(code: number) { count++; ops.push(code); }
  function word(n: number) { ops.push(n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24); }
  function variable(n: number) {
    while (n >= 128) { ops.push((n & 127) | 128); n >>>= 7; }
    ops.push(n);
  }
  function string(s: string) {
    variable(strings.length);
    variable(s.length);
    strings += s;
  }
  function attr(id: number, key: string, value: string) {
    if (!value) return;
    op(8); word(id); string(key); string(value);
  }
  while (cursor < tokens.length) {
    const kind = read();
    if (kind === "close") {
      if (stack.length === 1) throw Error("Unexpected close in web view.");
      stack.pop();
      continue;
    }
    const parent = stack[stack.length - 1];
    const id = ++nodes;
    if (kind === "text") {
      op(2); word(id); string(read());
    } else if (kind === "open") {
      const tag = read();
      if (!/^(div|span|p|h[1-6]|section|main|header|footer|strong|em|small|pre|code|ul|ol|li|button)$/.test(tag)) {
        throw Error(`Unsupported Blood Web preview element: ${tag}`);
      }
      op(1); word(id); string(tag); word(0); word(0);
      attr(id, "class", read());
      if (tag === "button") {
        attr(id, "data-key", read());
        attr(id, "aria-label", read());
        attr(id, "title", read());
        if (read() === "1") attr(id, "disabled", "disabled");
        if (read() !== "type" || read() !== "button") throw Error("Invalid button.");
        attr(id, "type", "button");
        const click = read();
        if (click !== "click" && click !== "stop") throw Error("Invalid event.");
        op(12); word(id); ops.push(1, 0, 1, click === "stop" ? 2 : 0); word(handlers++); word(0);
      }
      stack.push(id);
    } else throw Error("Unsupported web view operation.");
    op(4); word(parent); word(id);
  }
  if (stack.length !== 1) throw Error("Unclosed web view.");
  const bytes = new TextEncoder().encode(strings);
  const result = new Uint8Array(24 + ops.length + bytes.length);
  const header = new DataView(result.buffer);
  [0x504f5742, 0x10004, 1, count, ops.length, bytes.length].forEach((n, i) => header.setUint32(i * 4, n, true));
  result.set(ops, 24);
  result.set(bytes, 24 + ops.length);
  return result;
}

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
  function draw(json: string) {
    const patch = frame(json);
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
            const json = await session.send(index);
            if (!closed) draw(json);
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
      const runtime = await loadWasmInstance(source.href);
      checkOpen();
      const name = options.name ?? source.pathname.split("/").pop()!.replace(/\.wasm$/i, "");
      view = mountIsland(root, runtime, 1, name);
    } else {
      const vm = await prepare(previewSource(source), { ...options.libraries, "blood-web.blood": WEB_LIBRARY });
      if (closed) vm.close();
      checkOpen();
      session = vm;
      const json = await session.send();
      checkOpen();
      draw(json);
    }
    return island;
  } catch (error) {
    island.unmount();
    throw error;
  }
}
