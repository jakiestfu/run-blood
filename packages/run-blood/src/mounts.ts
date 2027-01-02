import type { BloodIsland, BloodRuntime } from "./index.js";
import { abortable } from "./compiler.js";
import { isBloodFile } from "./entry.js";
import { fetchSource } from "./source.js";

function container(target: string | HTMLElement) {
  const root = typeof target === "string" ? document.querySelector(target) : target;
  if (!(root instanceof HTMLElement) || root.matches("html, head, body, script, style") || root.querySelector("script")) {
    throw Error("Choose a dedicated Blood Web mount element.");
  }
  return root;
}

async function visible(root: HTMLElement, signal: AbortSignal) {
  if (!("IntersectionObserver" in window)) return;
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      observer.disconnect();
      reject(signal.reason);
    };
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      signal.removeEventListener("abort", cancel);
      resolve();
    });
    signal.addEventListener("abort", cancel, { once: true });
    observer.observe(root);
  });
}

export function createMounts(
  loadWeb: () => Promise<typeof import("./blood-web.js")>,
  compile: BloodRuntime["compile"]
) {
  const mounts = new WeakMap<HTMLElement, { result: Promise<BloodIsland>; controller?: AbortController }>();
  const waiting = new WeakMap<HTMLElement, Set<(result: Promise<BloodIsland>) => void>>();
  function record(root: HTMLElement, result: Promise<BloodIsland>, controller?: AbortController) {
    mounts.set(root, { result, controller });
    for (const notify of waiting.get(root) ?? []) notify(result);
    waiting.delete(root);
  }

  // Declarative tags can fail validation or lose a dependency before mount().
  function failed(root: HTMLElement, error: Error) {
    if (mounts.get(root)?.controller) return;
    const result = Promise.reject<BloodIsland>(error);
    result.catch(() => {}); // A script tag need not have a JS listener.
    record(root, result);
  }

  const api: Pick<BloodRuntime, "mount" | "whenMounted"> = {
    async whenMounted(target, { signal } = {}) {
      const root = container(target);
      const current = mounts.get(root);
      if (current) return abortable(current.result, signal);
      signal?.throwIfAborted();
      const listeners = waiting.get(root) ?? new Set();
      waiting.set(root, listeners);
      let resolve: (result: Promise<BloodIsland>) => void;
      const next = new Promise<BloodIsland>(done => { resolve = done; });
      listeners.add(resolve!);
      try { return await abortable(next, signal); }
      finally { listeners.delete(resolve!); }
    },
    async mount(target, source, options = {}) {
      const root = container(target);
      if (options.signal?.aborted) {
        failed(root, options.signal.reason);
        throw options.signal.reason;
      }
      mounts.get(root)?.controller?.abort();
      const controller = new AbortController();
      const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
      signal.addEventListener("abort", () => mounts.delete(root), { once: true });
      async function start() {
        if (options.load === "visible") await visible(root, signal);
        signal.throwIfAborted();
        const settings = { baseURL: source instanceof URL ? source : undefined, ...options, signal };
        const program = source instanceof URL && isBloodFile(source.pathname)
          ? fetchSource(source, settings.filename ?? source.href, signal) : source;
        const [web, input] = await Promise.all([loadWeb(), program]);
        signal.throwIfAborted();
        return web.mount(root, input, settings, compile, () => controller.abort());
      }
      const result = abortable(start(), signal);
      record(root, result, controller);
      return result;
    }
  };
  return { api, failed };
}
