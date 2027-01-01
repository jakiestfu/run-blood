import { parseProps, registerApp } from "./component.js";
import { progressText, showError, showTests } from "./display.js";
import { isWebApp } from "./entry.js";
import type { BloodPhase, BloodRuntime } from "./index.js";
import { fetchSource } from "./source.js";

function defaultOutput(tag: HTMLScriptElement, element: "pre" | "div" = "pre") {
  const target = document.createElement(element);
  target.className = "blood-output";
  target.setAttribute("aria-live", "polite");
  if (document.head.contains(tag)) document.body.append(target);
  else tag.after(target);
  return target;
}

function outputFor(tag: HTMLScriptElement) {
  const selector = tag.getAttribute("data-output");
  if (selector === null) return defaultOutput(tag);
  const target = document.querySelector(selector);
  // Never put source or results into an executable context or erase a script.
  if (!(target instanceof HTMLElement) || target.matches("script, style, html, head, body") ||
      target.querySelector("script")) {
    throw Error(`Expected data-output to select an existing text container: ${selector}`);
  }
  return target;
}

export function createScanner(runtime: BloodRuntime, expectMore: () => void) {
  // Retain library results only while the corresponding tags are alive.
  const seen = new WeakMap<HTMLScriptElement, { filename: string; source?: string } | null>();
  let pending = Promise.resolve();
  async function start(scope: ParentNode) {
    const libraries: Record<string, string> = Object.create(null);
    let missing: string | undefined;
    const tree = scope.getRootNode() as ParentNode;
    const selector = 'script[type="text/blood"]';
    const tags = Array.from(tree.querySelectorAll<HTMLScriptElement>(selector));
    if (tree instanceof HTMLScriptElement && tree.matches(selector)) tags.unshift(tree);
    if (tags.filter(tag => !seen.has(tag) && scope.contains(tag) &&
        !tag.matches("[data-library], [data-test]") && !/\.wasm(?:[?#]|$)/i.test(tag.src)).length > 1) expectMore();
    for (const [index, tag] of tags.entries()) {
      const previous = seen.get(tag);
      if (previous) {
        if (previous.source === undefined) missing = previous.filename;
        else libraries[previous.filename] = previous.source;
      }
      if (previous !== undefined || !scope.contains(tag)) continue;
      const library = tag.hasAttribute("data-library");
      const testing = tag.hasAttribute("data-test");
      const src = tag.getAttribute("src");
      const filename = src ?? `inline-${index + 1}.blood`;
      seen.set(tag, library ? { filename } : null);
      const emit = (type: "blood:progress" | "blood:error" | "blood:mount" | "blood:result", detail: unknown) =>
        tag.dispatchEvent(new CustomEvent(type, { bubbles: true, detail }));
      let target: HTMLElement | undefined;
      let web = false;
      function onProgress(phase: BloodPhase) {
        if (target) target.textContent = progressText(phase, web);
        emit("blood:progress", phase);
      }
      try {
        if (src !== null && (!src.trim() || tag.text.trim())) throw Error("Use either src or inline Blood source.");
        const url = src ? new URL(src, document.baseURI) : null;
        const selector = tag.getAttribute("data-mount");
        const mount = selector !== null;
        const compiled = url && /\.wasm$/i.test(url.pathname);
        const textOnly = library || testing || tag.hasAttribute("data-output");
        const props = parseProps(tag.getAttribute("data-props"));
        if (tag.hasAttribute("data-wasi")) {
          if (!compiled || mount || props || library || testing) throw Error("Expected a .wasm command for data-wasi.");
          target = outputFor(tag);
          const result = await runtime.runWasm(url, { onProgress });
          target.classList.remove("blood-error");
          target.textContent = result;
          emit("blood:result", result);
          continue;
        }
        if ((mount || props || compiled) && textOnly) {
          throw Error("A Blood Web app cannot be a library, test or text output.");
        }
        if (library && testing) throw Error("Choose either data-library or data-test.");
        if (!library && tag.hasAttribute("data-output")) target = outputFor(tag);
        if (missing !== undefined && !library) {
          throw Error(`Missing Blood library: ${missing}`);
        }
        const source = compiled ? url : url ? await fetchSource(url, filename) : tag.text;
        if (mount || props || source instanceof URL || (!textOnly && isWebApp(source))) {
          web = true;
          const root = selector === null ? defaultOutput(tag, "div") : document.querySelector(selector);
          if (!(root instanceof HTMLElement)) throw Error("Expected data-mount to select a Blood Web container.");
          if (selector === null) target = root;
          const island = await runtime.mount(root, source, {
            filename, libraries, onProgress, name: tag.dataset.name, props,
            onError(error) {
              showError(root, error);
              emit("blood:error", error);
            }
          });
          emit("blood:mount", island);
          continue;
        }
        if (library) {
          seen.set(tag, { filename, source });
          libraries[filename] = source;
          continue;
        }
        target ??= defaultOutput(tag);
        target.classList.remove("blood-error");
        target.classList.toggle("blood-tests", testing);
        target.textContent = "Preparing…";
        const result = await (testing ? runtime.test : runtime.run)(source, { filename, libraries, onProgress });
        if (typeof result === "string") target.textContent = result;
        else showTests(target, result);
        emit("blood:result", result);
      } catch (error) {
        if (library) missing = filename;
        const detail = error instanceof Error ? error : Error(String(error));
        showError(target ?? defaultOutput(tag), detail);
        emit("blood:error", detail);
      }
    }
  }
  return (root: ParentNode = document) => {
    const task = pending.then(() => start(root));
    pending = task.catch(() => {});
    return task;
  };
}

export function install(runtime: BloodRuntime) {
  const start = () => void runtime.scan();
  window.RunBlood = Object.freeze(runtime);
  registerApp(runtime);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
