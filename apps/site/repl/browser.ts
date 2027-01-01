// Pointer capture, scroll offsets and Shiki operate on native editor elements.
export function connectEditor(source: HTMLTextAreaElement, layout: string | null) {
  const syntax = document.querySelector("#syntax")!;
  const lines = document.querySelector("#lines")!;
  const workspace = document.querySelector<HTMLElement>(".workspace")!;
  const divider = document.querySelector<HTMLElement>('[role="separator"]')!;
  const stacked = matchMedia(layout === "stacked" ? "all" : layout === "columns" ? "not all" : "(width < 48rem)");
  function resetSplit() {
    workspace.classList.toggle("stacked", stacked.matches);
    resize(55);
  }
  function resize(percent: number) {
    const split = Math.max(20, Math.min(80, Math.round(percent)));
    workspace.style.setProperty("--split", split + "%");
    divider.setAttribute("aria-valuenow", String(split));
    divider.setAttribute("aria-orientation", stacked.matches ? "horizontal" : "vertical");
  }
  resetSplit();
  stacked.addEventListener("change", resetSplit);
  divider.addEventListener("pointerdown", event => {
    event.preventDefault();
    divider.setPointerCapture(event.pointerId);
  });
  divider.addEventListener("pointermove", event => {
    if (!divider.hasPointerCapture(event.pointerId)) return;
    const box = workspace.getBoundingClientRect();
    resize(100 * (stacked.matches ? (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width));
  });
  divider.addEventListener("dblclick", () => resize(55));
  divider.addEventListener("keydown", event => {
    const [decrease, increase] = stacked.matches ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
    if (event.key !== decrease && event.key !== increase) return;
    event.preventDefault();
    resize(Number(divider.getAttribute("aria-valuenow")) + (event.key === increase ? 5 : -5));
  });

  function syncScroll() {
    syntax.scrollTo(source.scrollLeft, source.scrollTop);
    lines.scrollTop = source.scrollTop;
  }

  const worker = new Worker(new URL("./highlight.ts", import.meta.url), { type: "module" });
  let paintTimer: number;
  worker.onmessage = ({ data }: MessageEvent<{ text: string; tokens: {content: string; color: string}[][] }>) => {
    if (data.text !== source.value) return;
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
    syntax.replaceChildren(fragment);
    syncScroll();
  };

  function highlight() {
    const text = source.value;
    lines.textContent = Array.from({ length: text.split("\n").length }, (_, i) => i + 1).join("\n");
    syntax.textContent = text + "\n";
    syncScroll();
    clearTimeout(paintTimer);
    if (text.length <= 65536) paintTimer = window.setTimeout(() => worker.postMessage(text), 65);
  }

  source.addEventListener("scroll", syncScroll);
  return { highlight, syncScroll };
}
