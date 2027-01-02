type Tokens = { content: string; color: string }[][];

// Plain text stays editable while Shiki loads in the background.
export class Editor {
  readonly input = document.createElement("textarea");
  private syntax = document.createElement("pre");
  private lines = document.createElement("pre");
  private worker?: Worker;
  private timer?: number;
  private language = "blood";

  constructor(root: HTMLElement) {
    root.append(this.lines, this.syntax, this.input);
    this.input.id = "source";
    this.input.setAttribute("aria-label", "Blood source");
    this.syntax.className = "syntax";
    this.lines.className = "lines";
    this.syntax.setAttribute("aria-hidden", "true");
    this.lines.setAttribute("aria-hidden", "true");
    this.input.wrap = "off";
    this.input.spellcheck = false;
    this.input.autocomplete = "off";
    this.input.autocapitalize = "off";
    this.input.setAttribute("autocorrect", "off");
    this.input.onscroll = () => this.syncScroll();
    this.input.addEventListener("input", () => this.highlight());
  }

  connect() {
    const url = new URL("./highlight.js", import.meta.url);
    const script = URL.createObjectURL(new Blob([
      `import { tokenize } from ${JSON.stringify(url.href)};
       self.onmessage = async ({data: {text, lang}}) => postMessage({text, tokens: await tokenize(text, lang)});`
    ], { type: "text/javascript" }));
    try { this.worker = new Worker(script, { type: "module" }); }
    finally { URL.revokeObjectURL(script); }
    this.worker.onmessage = ({ data }: MessageEvent<{ text: string; tokens: Tokens }>) => {
      if (data.text !== this.input.value) return;
      const fragment = document.createDocumentFragment();
      for (const line of data.tokens) {
        for (const token of line) {
          const span = document.createElement("span");
          span.style.color = token.color;
          span.textContent = token.content;
          fragment.append(span);
        }
        fragment.append("\n");
      }
      this.syntax.replaceChildren(fragment);
      this.syncScroll();
    };
    this.highlight();
  }

  disconnect() {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = undefined;
  }

  open(text: string, language: "blood" | "html" = "blood") {
    this.language = language;
    this.input.value = text;
    this.input.setSelectionRange(0, 0);
    this.input.scrollTo(0, 0);
    this.highlight();
  }

  select(start: number, end: number) {
    const input = this.input;
    input.focus();
    input.setSelectionRange(start, end);
    const line = input.value.slice(0, start).split("\n").length - 1;
    input.scrollTop = line * parseFloat(getComputedStyle(input).lineHeight) - input.clientHeight / 2;
    this.syncScroll();
  }

  syncScroll() {
    this.syntax.scrollTo(this.input.scrollLeft, this.input.scrollTop);
    this.lines.scrollTop = this.input.scrollTop;
  }

  private highlight() {
    const text = this.input.value;
    this.lines.textContent = Array.from({ length: text.split("\n").length }, (_, i) => i + 1).join("\n");
    this.syntax.textContent = text + "\n";
    this.syncScroll();
    clearTimeout(this.timer);
    if (text.length <= 65536) this.timer = window.setTimeout(() =>
      this.worker?.postMessage({ text, lang: this.language }), 65);
  }
}

export function connectDivider(root: ShadowRoot) {
  const divider = root.querySelector<HTMLElement>('[role="separator"]')!;
  const workspace = root.querySelector<HTMLElement>(".workspace")!;
  const split = (value: number) => {
    const percent = Math.max(20, Math.min(80, Math.round(value)));
    workspace.style.setProperty("--split", percent + "%");
    divider.setAttribute("aria-valuenow", String(percent));
  };
  split(55);
  divider.onpointerdown = event => { event.preventDefault(); divider.setPointerCapture(event.pointerId); };
  divider.onpointermove = event => {
    if (!divider.hasPointerCapture(event.pointerId)) return;
    const rect = workspace.getBoundingClientRect();
    split(100 * (workspace.classList.contains("stacked") ? (event.clientY - rect.top) / rect.height : (event.clientX - rect.left) / rect.width));
  };
  divider.ondblclick = () => split(55);
  divider.onkeydown = event => {
    const keys = workspace.classList.contains("stacked") ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    split(Number(divider.getAttribute("aria-valuenow")) + (event.key === keys[0] ? -5 : 5));
  };
}
