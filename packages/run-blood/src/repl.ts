import { mount, run, runWasm, test, type BloodError, type BloodIsland, type MountOptions, type TestReport } from "./index.js";
import { isWebApp } from "./entry.js";
import { progressText, showError, showTests } from "./display.js";
import { connectDivider, Editor } from "./editor.js";
import { scrollTabs } from "./tabs.js";
import controls from "./controls.css";
import styles from "./repl.css";

type Mode = "run" | "test" | "web";
export type BloodExamples = Record<string, string | {
  source: string;
  label?: string;
  filename?: string;
  mode?: Mode;
}>;
type Result = string | TestReport | BloodIsland;

/** A local editor. The first Blood file runs, independently of the visible tab. */
export interface BloodRepl extends HTMLElement {
  options: MountOptions;
  examples: BloodExamples;
  /** Selected example key, or an empty string for a custom project. */
  example: string;
  /** Hosts with external controls can place the same picker in their own toolbar. */
  readonly examplePicker: HTMLSelectElement;
  source: string;
  files: Record<string, string>;
  activeFile: string;
  mode: Mode;
  tabOverflow: "scroll" | "wrap";
  readonly running: boolean;
  /** Per-run options override defaults. Hosts can supply extracted source or a precompiled URL. */
  run(options?: MountOptions, program?: string | URL): Promise<Result>;
  stop(status?: string, message?: string): void;
}

declare global {
  interface HTMLElementTagNameMap { "blood-repl": BloodRepl }
}

const template = `<style>${styles}${controls}</style>
<header>
  <select class="repl-select" id="example" aria-label="Example" hidden></select>
  <select class="repl-select" id="mode" aria-label="Mode"><option value="run">Program</option><option value="web">Web</option><option value="test">Tests</option></select>
  <button class="run-button" aria-keyshortcuts="Control+Enter Meta+Enter">Run</button>
</header>
<div class="workspace">
  <section>
    <div class="files"><div id="tabs" class="tabs" role="tablist" aria-label="Files"></div><slot></slot></div>
    <div id="code" class="editor" role="tabpanel"></div>
  </section>
  <div role="separator" tabindex="0" aria-label="Resize editor" aria-controls="code" aria-valuemin="20" aria-valuemax="80"></div>
  <section class="output" aria-label="Output" status="ready">
    <div class="output-bar">Output<span role="status">ready</span></div>
    <div class="result" id="output" aria-live="polite"></div>
  </section>
</div>`;

if (typeof customElements !== "undefined" && !customElements.get("blood-repl")) {
  customElements.define("blood-repl", class extends HTMLElement implements BloodRepl {
    static observedAttributes = ["examples", "source", "files", "filename", "mode", "layout", "readonly", "autorun"];
    declare options: MountOptions;
    readonly examplePicker: HTMLSelectElement;
    private presets: BloodExamples = {};
    private project: Record<string, string> = { "main.blood": "namespace demo\npub fn main() -> i64 { 6 * 7 }" };
    private selected = "main.blood";
    private controller?: AbortController;
    private timer?: number;
    private root = this.attachShadow({ mode: "open" });
    private editor: Editor;
    private tabScroll?: ReturnType<typeof scrollTabs>;
    private get tabs() { return this.root.querySelector<HTMLElement>("#tabs")!; }
    private get output() { return this.root.querySelector<HTMLElement>("#output")!; }
    private get button() { return this.root.querySelector("button")!; }
    private get entry() { return Object.keys(this.project).find(name => name.endsWith(".blood")) ?? Object.keys(this.project)[0]; }
    private resize = new ResizeObserver(() => this.layout());

    constructor() {
      super();
      this.options ??= {};
      this.root.innerHTML = template;
      this.examplePicker = this.root.querySelector<HTMLSelectElement>("#example")!;
      this.examplePicker.onchange = () => { this.example = this.examplePicker.value; };
      this.editor = new Editor(this.root.querySelector("#code")!);
      this.editor.input.oninput = () => {
        this.project[this.selected] = this.editor.input.value;
        this.changed();
        this.emit("blood:edit", this.selected);
      };
      this.button.onclick = () => this.running ? this.stop() : this.start();
      this.root.querySelector<HTMLSelectElement>("#mode")!.onchange = event => {
        this.mode = (event.target as HTMLSelectElement).value as Mode;
      };
      this.addEventListener("keydown", event => {
        if (this.getAttribute("controls") === "external") return;
        if (event.key === "Escape") this.stop();
        if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
          event.preventDefault();
          this.start();
        }
      });
      this.tabs.onkeydown = event => {
        const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
        const i = keys.indexOf(event.key);
        if (i < 0) return;
        event.preventDefault();
        const tabs = [...this.tabs.querySelectorAll("button")];
        const index = tabs.indexOf(event.target as HTMLButtonElement);
        const indices = [(index + 1) % tabs.length, (index + tabs.length - 1) % tabs.length, 0, tabs.length - 1];
        const next = tabs[indices[i]];
        next.click();
        next.focus();
      };
      connectDivider(this.root);
    }

    connectedCallback() {
      // Replay values assigned by a host before customElements.define().
      for (const key of ["examples", "example", "source", "files", "activeFile", "mode", "tabOverflow"] as const) {
        if (!Object.hasOwn(this, key)) continue;
        const value = this[key];
        Reflect.deleteProperty(this, key);
        Reflect.set(this, key, value);
      }
      this.resize.observe(this);
      this.layout();
      this.renderTabs();
      this.editor.connect();
      this.changed();
    }
    disconnectedCallback() {
      this.tabScroll?.disconnect();
      this.resize.disconnect();
      this.editor.disconnect();
      this.stop();
    }
    attributeChangedCallback(name: string) {
      if (name === "examples") this.examples = JSON.parse(this.getAttribute(name) ?? "{}");
      else if (name === "source") this.source = this.getAttribute(name) ?? "";
      else if (name === "files" && this.hasAttribute("files")) this.files = JSON.parse(this.getAttribute("files")!);
      else if (name === "filename" && Object.keys(this.project).length === 1) this.source = this.source;
      else if (name === "layout") this.layout();
      else if (name === "readonly") this.open();
      else this.changed();
    }

    focus(options?: FocusOptions) { this.editor.input.focus(options); }
    get tabOverflow(): "scroll" | "wrap" { return this.getAttribute("tab-overflow") === "wrap" ? "wrap" : "scroll"; }
    set tabOverflow(value: "scroll" | "wrap") { this.setAttribute("tab-overflow", value); }

    private layout() {
      const layout = this.getAttribute("layout");
      const stacked = layout === "stacked" || (layout !== "columns" && this.clientWidth < 768);
      this.root.querySelector(".workspace")!.classList.toggle("stacked", stacked);
      this.root.querySelector('[role="separator"]')!.setAttribute("aria-orientation", stacked ? "horizontal" : "vertical");
    }

    get mode(): Mode {
      const mode = this.getAttribute("mode");
      if (mode === "web" || mode === "test" || mode === "run") return mode;
      if (/(?:^|[._-])tests?\.blood$/i.test(this.entry)) return "test";
      return isWebApp(this.source) ? "web" : "run";
    }
    set mode(value: Mode) {
      if (value !== this.getAttribute("mode")) this.setAttribute("mode", value);
    }
    get examples() { return this.presets; }
    set examples(value: BloodExamples) {
      const entries = Object.entries(value);
      const options = entries.map(([key, item]) => {
        if (!key || typeof (typeof item === "string" ? item : item?.source) !== "string") {
          throw TypeError("Expected named examples with Blood source.");
        }
        return new Option(typeof item === "string" ? key : item.label ?? key, key);
      });
      const custom = new Option("Custom project", "");
      custom.disabled = custom.hidden = true;
      this.presets = { ...value };
      this.examplePicker.replaceChildren(custom, ...options);
      this.examplePicker.hidden = !options.length;
      if (options.length) this.example = options[0].value;
    }
    get example() { return this.examplePicker.value; }
    set example(key: string) {
      if (!Object.hasOwn(this.presets, key)) throw RangeError("Unknown example: " + key);
      const value = this.presets[key];
      const item = typeof value === "string" ? { source: value } : value;
      if (item.mode) this.mode = item.mode;
      else this.removeAttribute("mode");
      this.files = { [item.filename || this.getAttribute("filename") || "main.blood"]: item.source };
      this.examplePicker.value = key;
      this.emit("blood:example", key);
    }

    get source() { return this.project[this.entry]; }
    set source(text: string) { this.files = { [this.getAttribute("filename") || "main.blood"]: text }; }
    get files() { return { ...this.project }; }
    set files(value: Record<string, string>) {
      const names = Object.keys(value);
      if (!names.length || names.some(name => !name || typeof value[name] !== "string")) throw TypeError("Expected named source files.");
      // Updating an HTML companion tab must not tear down a running Blood Web app.
      const previewOnly = this.entry.endsWith(".blood") && Object.keys(this.project).length === names.length &&
        names.every(name => Object.hasOwn(this.project, name) && (name.endsWith(".html") || value[name] === this.project[name])) &&
        names.find(name => name.endsWith(".blood")) === this.entry &&
        names.some(name => name.endsWith(".html") && value[name] !== this.project[name]);
      this.examplePicker.value = "";
      this.project = { ...value };
      this.selected = names[0];
      this.renderTabs();
      if (!previewOnly) this.changed();
    }
    get activeFile() { return this.selected; }
    set activeFile(name: string) {
      if (!Object.hasOwn(this.project, name)) throw Error("Unknown file: " + name);
      if (name === this.selected) return;
      this.selected = name;
      this.open();
      this.emit("blood:tab", name);
    }

    private renderTabs() {
      if (!this.isConnected) return;
      this.tabScroll?.disconnect();
      const names = Object.keys(this.project);
      const entry = this.entry;
      const multiple = names.filter(n => n.endsWith(".blood")).length > 1;
      this.tabs.replaceChildren(...names.map(name => {
        const tab = document.createElement("button");
        tab.textContent = name;
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-controls", "code");
        if (name === entry && multiple) {
          tab.dataset.entry = "";
          tab.title = "Entry point";
        }
        tab.onclick = () => { this.activeFile = name; };
        return tab;
      }));
      this.tabScroll = scrollTabs(this.tabs);
      this.open();
    }

    private open() {
      for (const tab of this.tabs.querySelectorAll("button")) {
        const active = tab.textContent === this.selected;
        tab.id = active ? "filename" : "";
        tab.tabIndex = active ? 0 : -1;
        tab.setAttribute("aria-selected", String(active));
        if (active) this.tabScroll?.reveal(tab);
      }
      const html = this.selected.endsWith(".html");
      this.editor.input.readOnly = this.hasAttribute("readonly") || (html && this.selected !== this.entry);
      this.editor.open(this.project[this.selected], html ? "html" : "blood");
    }

    private emit(type: string, detail: unknown) {
      this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true }));
    }
    private status(text: string) {
      this.root.querySelector(".output")!.setAttribute("status", text);
      this.root.querySelector('[role="status"]')!.textContent = text;
      this.button.textContent = this.running ? "Stop" : "Run";
      this.emit("blood:status", { text, running: this.running });
    }
    private changed() {
      if (!this.isConnected) return;
      this.root.querySelector<HTMLSelectElement>("#mode")!.value = this.mode;
      const auto = this.hasAttribute("autorun");
      this.stop(auto ? "waiting…" : "ready");
      if (auto) this.timer = window.setTimeout(() => this.start(), 450);
    }
    private start() { void this.run().catch(() => {}); } // Diagnostics are shown in the panel.
    get running() { return !!this.controller; }
    stop(status = "stopped", message = "") {
      clearTimeout(this.timer);
      const controller = this.controller;
      this.controller = undefined;
      controller?.abort();
      this.output.textContent = message;
      this.output.classList.remove("blood-error");
      this.status(status);
    }

    async run(overrides: MountOptions = {}, program: string | URL = this.source) {
      this.stop("ready");
      const options = { ...this.options, ...overrides };
      const controller = this.controller = new AbortController();
      const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
      const aborted = () => { if (this.controller === controller) this.stop(); };
      signal.addEventListener("abort", aborted, { once: true });
      const start = performance.now();
      const fail = (error: Error) => {
        if (signal.aborted) return;
        this.stop("failed");
        const location = (error as BloodError).location;
        if (location) {
          const button = document.createElement("button");
          showError(button, error);
          button.onclick = () => {
            this.activeFile = Object.hasOwn(this.project, location.filename) ? location.filename : this.entry;
            const offset = this.activeFile.endsWith(".html") && typeof program === "string" ? Math.max(0, this.editor.input.value.indexOf(program)) : 0;
            this.editor.select(offset + location.start, offset + location.end);
          };
          this.output.classList.add("blood-error");
          this.output.append(button);
        } else showError(this.output, error);
        this.emit("blood:error", error);
        options.onError?.(error);
      };
      const entry = this.entry;
      const libraries = Object.fromEntries(Object.entries(this.project).filter(([name]) => name !== entry && !name.endsWith(".html")));
      const settings: MountOptions = {
        filename: entry, ...options, libraries: { ...options.libraries, ...libraries }, signal,
        onProgress: phase => {
          if (signal.aborted) return;
          this.status(progressText(phase));
          this.emit("blood:progress", phase);
          options.onProgress?.(phase);
        },
        onError: fail
      };
      try {
        this.status("preparing…");
        signal.throwIfAborted();
        const result = this.mode === "web" ? await mount(this.output, program, settings)
          : program instanceof URL ? await runWasm(program, settings)
          : this.mode === "test" ? await test(program, settings) : await run(program, settings);
        signal.throwIfAborted();
        if (typeof result === "string") this.output.textContent = result;
        else if ("tests" in result) showTests(this.output, result);
        else {
          this.status("running");
          this.emit("blood:mount", result);
          return result;
        }
        this.controller = undefined;
        this.status(this.output.classList.contains("blood-error") ? "failed" : `done · ${Math.round(performance.now() - start)} ms`);
        this.emit("blood:result", result);
        return result;
      } catch (error) {
        if (signal.aborted) aborted();
        else fail(error instanceof Error ? error : Error(String(error)));
        throw error;
      } finally {
        if (this.controller !== controller) signal.removeEventListener("abort", aborted);
      }
    }
  });
}
