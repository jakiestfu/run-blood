import { showError, showTests } from "./display.js";
import { isWebApp } from "./entry.js";
import type { BloodRuntime } from "./index.js";

async function fetchSource(url: URL, filename: string) {
  const response = await fetch(url).catch(() => {
    throw Error(`Could not fetch ${filename}. Check the URL and CORS settings.`);
  });
  if (!response.ok) throw Error(`Could not fetch ${filename} (HTTP ${response.status}).`);
  return response.text();
}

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

export function install(runtime: BloodRuntime) {
  async function start() {
    const libraries: Record<string, string> = Object.create(null);
    let missing: string | undefined;
    const tags = document.querySelectorAll<HTMLScriptElement>('script[type="text/blood"]');
    for (const [index, tag] of tags.entries()) {
      const library = tag.hasAttribute("data-library");
      const testing = tag.hasAttribute("data-test");
      const src = tag.getAttribute("src");
      const filename = src ?? `inline-${index + 1}.blood`;
      const emit = (type: "blood:error" | "blood:mount" | "blood:result", detail: unknown) =>
        tag.dispatchEvent(new CustomEvent(type, { bubbles: true, detail }));
      let target: HTMLElement | undefined;
      try {
        if (src !== null && (!src.trim() || tag.text.trim())) throw Error("Use either src or inline Blood source.");
        const url = src ? new URL(src, document.baseURI) : null;
        const pkg = tag.getAttribute("data-package");
        if (pkg !== null && pkg !== "blood-web") throw Error(`Unknown Blood package: ${pkg}`);
        const selector = tag.getAttribute("data-mount");
        const mount = pkg || selector !== null;
        const compiled = url && /\.wasm$/i.test(url.pathname);
        const textOnly = library || testing || tag.hasAttribute("data-output");
        if ((mount || compiled) && textOnly) {
          throw Error("A Blood Web app cannot be a library, test or text output.");
        }
        if (library && testing) throw Error("Choose either data-library or data-test.");
        if (!library && tag.hasAttribute("data-output")) target = outputFor(tag);
        if (missing !== undefined && !library) {
          throw Error(`Missing Blood library: ${missing}`);
        }
        const source = compiled ? url : url ? await fetchSource(url, filename) : tag.text;
        if (mount || source instanceof URL || (!textOnly && isWebApp(source))) {
          const root = selector === null ? defaultOutput(tag, "div") : document.querySelector(selector);
          if (!(root instanceof HTMLElement)) throw Error("Expected data-mount to select a Blood Web container.");
          if (selector === null) target = root;
          const island = await runtime.mount(root, source, {
            filename, libraries, name: tag.dataset.name,
            onError(error) {
              showError(root, error);
              emit("blood:error", error);
            }
          });
          emit("blood:mount", island);
          continue;
        }
        if (library) {
          libraries[filename] = source;
          continue;
        }
        target ??= defaultOutput(tag);
        target.classList.remove("blood-error");
        target.classList.toggle("blood-tests", testing);
        target.textContent = "Running…";
        const result = await (testing ? runtime.test : runtime.run)(source, { filename, libraries });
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
  window.RunBlood = window.BloodInline = Object.freeze(runtime);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
