import { showError } from "./display.js";
import type { BloodRuntime } from "./index.js";

export function parseProps(json: string | null): Record<string, unknown> | undefined {
  if (json === null) return;
  const value = JSON.parse(json);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw TypeError("Expected a JSON object for props.");
  return value;
}

// Leave global HTML attributes to the browser. prop-* also covers names
// like title that would otherwise collide with built-in attributes.
function field(name: string) {
  if (name.startsWith("prop-")) return name.slice(5);
  if (/^(src|name|props|class|style|role|slot|is|part|tabindex|contenteditable|data-.*|aria-.*|on.*)$/.test(name)
      || name in HTMLElement.prototype) return;
  return name;
}

function attributes(element: HTMLElement) {
  const fields = Object.create(null);
  for (const { name, value } of element.attributes) {
    const key = field(name);
    if (!key) continue;
    try { fields[key] = JSON.parse(value); }
    catch { fields[key] = value; }
  }
  const props = Object.assign(fields, parseProps(element.getAttribute("props")));
  return Object.keys(props).length ? props : undefined;
}

export function registerApp(runtime: BloodRuntime, failed: (root: HTMLElement, error: Error) => void) {
  if (customElements.get("blood-app")) return;
  customElements.define("blood-app", class extends HTMLElement {
    private controller?: AbortController;
    private readonly changes = new MutationObserver(records => {
      if (records.some(({ attributeName: key }) =>
        key && (["src", "name", "props", "data-load"].includes(key) || field(key)))) void this.render();
    });

    connectedCallback() {
      this.changes.observe(this, { attributes: true });
      void this.render();
    }
    disconnectedCallback() {
      this.changes.disconnect();
      this.controller?.abort();
    }

    private async render() {
      this.controller?.abort();
      const src = this.getAttribute("src")?.trim();
      if (!this.isConnected || !src) return;
      const { signal } = this.controller = new AbortController();
      const emit = (type: string, detail?: unknown) =>
        this.dispatchEvent(new CustomEvent(type, { bubbles: true, detail }));
      const fail = (error: Error) => {
        if (signal.aborted) return;
        showError(this, error);
        emit("blood:error", error);
      };
      if (this.classList.contains("blood-error")) {
        this.classList.remove("blood-error");
        this.replaceChildren();
      }
      try {
        const url = new URL(src, this.baseURI);
        const load = this.dataset.load;
        if (load !== undefined && load !== "visible") throw Error('Use data-load="visible" to defer an app.');
        const element = this;
        const island = await runtime.mount(this, url, {
          onProgress: phase => emit("blood:progress", phase),
          get props() { return attributes(element); },
          load, signal, name: this.getAttribute("name") ?? undefined, filename: src, onError: fail
        });
        if (signal.aborted) return;
        signal.addEventListener("abort", () => emit("blood:unmount"), { once: true });
        emit("blood:mount", island);
      } catch (error) {
        if (signal.aborted) return;
        const detail = error instanceof Error ? error : Error(String(error));
        failed(this, detail);
        fail(detail);
      }
    }
  });
}
