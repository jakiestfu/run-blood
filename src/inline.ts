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

export function install(runtime: BloodRuntime) {
  async function start() {
    const libraries: Record<string, string> = Object.create(null);
    let missing: string | undefined;
    const tags = document.querySelectorAll<HTMLScriptElement>('script[type="text/blood"]');
    for (const [index, tag] of tags.entries()) {
      const library = tag.hasAttribute("data-library");
      const testing = tag.hasAttribute("data-test");
      const filename = tag.getAttribute("src") ?? `inline-${index + 1}.blood`;
      const target = document.createElement("pre");
      target.className = "blood-output";
      target.setAttribute("aria-live", "polite");
      if (document.head.contains(tag)) document.body.append(target);
      else tag.after(target);
      target.textContent = "Running…";
      try {
        if (library && testing) throw Error("Choose either data-library or data-test.");
        if (!library && missing) throw Error(`Missing Blood library: ${missing}`);
        const source = await load(tag, filename);
        if (library) {
          libraries[filename] = source;
          target.remove();
        } else if (testing) {
          target.classList.add("blood-tests");
          showTests(target, await runtime.test(source, { filename, libraries }));
        } else {
          target.textContent = await runtime.run(source, { filename, libraries });
        }
      } catch (error) {
        if (library) missing = filename;
        showError(target, error);
      }
    }
  }
  window.BloodInline = Object.freeze(runtime);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
