export function connectCode(source: HTMLTextAreaElement) {
  const syntax = document.querySelector("#syntax")!;
  const lines = document.querySelector("#lines")!;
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

  function highlight(lang: "blood" | "html" = "blood") {
    const text = source.value;
    lines.textContent = Array.from({ length: text.split("\n").length }, (_, i) => i + 1).join("\n");
    syntax.textContent = text + "\n";
    syncScroll();
    clearTimeout(paintTimer);
    if (text.length <= 65536) paintTimer = window.setTimeout(() => worker.postMessage({ text, lang }), 65);
  }

  source.addEventListener("scroll", syncScroll);
  return { highlight, syncScroll };
}
