import { showError, showTests } from "./display.js";
import type { BloodRuntime } from "./index.js";

async function load(tag: HTMLScriptElement, filename: string) {
  if (!tag.hasAttribute("src")) return tag.text;
  if (!filename.trim() || tag.text.trim()) throw Error("Use either src or inline Blood source.");
  const url = new URL(filename, document.baseURI);
  const response = await fetch(url).catch(() => {
    throw Error(`Could not fetch ${filename}. Check the URL and CORS settings.`);
  });
  if (!response.ok) throw Error(`Could not fetch ${filename} (HTTP ${response.status}).`);
  return response.text();
}

function defaultOutput(tag: HTMLScriptElement) {
  const target = document.createElement("pre");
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
      const filename = tag.getAttribute("src") ?? `inline-${index + 1}.blood`;
      let target: HTMLElement | undefined;
      try {
        const pkg = tag.getAttribute("data-package");
        if (pkg !== null && pkg !== "blood-web") throw Error(`Unknown Blood package: ${pkg}`);
        if (pkg === "blood-web") {
          if (library || testing || tag.hasAttribute("data-output")) {
            throw Error("Use data-mount alone with the Blood Web package.");
          }
          if (missing) throw Error(`Missing Blood library: ${missing}`);
          const selector = tag.getAttribute("data-mount");
          const root = selector && document.querySelector(selector);
          if (!(root instanceof HTMLElement)) throw Error("Expected data-mount to select a Blood Web container.");
          const url = tag.hasAttribute("src") ? new URL(filename, document.baseURI) : null;
          if (url && tag.text.trim()) throw Error("Use either src or inline Blood source.");
          const source = url && /\.wasm$/i.test(url.pathname) ? url : await load(tag, filename);
          const island = await runtime.mount(root, source, {
            filename, libraries, name: tag.dataset.name,
            onError(error) {
              showError(root, error);
              tag.dispatchEvent(new CustomEvent("blood:error", { bubbles: true, detail: error }));
            }
          });
          tag.dispatchEvent(new CustomEvent("blood:mount", { bubbles: true, detail: island }));
          continue;
        }
        if (tag.hasAttribute("data-mount")) throw Error('Use data-package="blood-web" with data-mount.');
        if (library && testing) throw Error("Choose either data-library or data-test.");
        if (library) {
          libraries[filename] = await load(tag, filename);
          continue;
        }
        target = outputFor(tag);
        target.classList.remove("blood-error");
        target.classList.toggle("blood-tests", testing);
        target.textContent = "Running…";
        if (missing) throw Error(`Missing Blood library: ${missing}`);
        const source = await load(tag, filename);
        const result = await (testing ? runtime.test : runtime.run)(source, { filename, libraries });
        if (typeof result === "string") target.textContent = result;
        else showTests(target, result);
        tag.dispatchEvent(new CustomEvent("blood:result", { bubbles: true, detail: result }));
      } catch (error) {
        if (library) missing = filename;
        const detail = error instanceof Error ? error : Error(String(error));
        showError(target ?? defaultOutput(tag), detail);
        tag.dispatchEvent(new CustomEvent("blood:error", { bubbles: true, detail }));
      }
    }
  }
  window.BloodInline = Object.freeze(runtime);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
