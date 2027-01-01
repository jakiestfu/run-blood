import type { BloodRuntime } from "../packages/run-blood/src/index.js";

declare const FILE_SOURCE: string;
declare const PROGRAMS: string[];
const tabs = document.querySelectorAll<HTMLButtonElement>(".bar [aria-pressed]");
const snippets = document.querySelectorAll<HTMLElement>("code [data-snippet]");
const loader = document.querySelector("#loader")!;
const copy = document.querySelector<HTMLButtonElement>("#copy")!;
const run = document.querySelector<HTMLButtonElement>("#run")!;
const edit = document.querySelector<HTMLAnchorElement>("#edit")!;
const file = document.querySelector<HTMLAnchorElement>("#file")!;
const output = document.querySelector<HTMLElement>("#output")!;
let controller: AbortController | undefined;
let reset: number;

function select(index: number) {
  controller?.abort();
  tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", String(i === index)));
  snippets.forEach((snippet, i) => { snippet.hidden = i !== index; });
  const snippet = snippets[index];
  const html = loader.textContent + snippet.textContent;
  const tag = new DOMParser().parseFromString(html, "text/html").querySelector<HTMLScriptElement>('script[type="text/blood"]')!;
  const name = tag.src.split("/").pop()!;
  const web = tag.hasAttribute("data-mount");
  file.hidden = !name;
  file.textContent = name;
  file.href = name;
  edit.hash = web ? "example=score" : new URLSearchParams({
    file: name || "main.blood", source: name ? FILE_SOURCE : tag.text.trim().replace(/^  /gm, "")
  }).toString();
  output.replaceChildren();
  run.disabled = false;
  copy.textContent = "Copy";
  copy.onclick = async () => {
    window.clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(html);
      copy.textContent = "Copied";
    } catch {
      window.getSelection()?.selectAllChildren(snippet.parentElement!);
      copy.textContent = "Selected";
    }
    reset = window.setTimeout(() => { copy.textContent = "Copy"; }, 2000);
  };
  run.onclick = async () => {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    run.disabled = true;
    output.textContent = "Running…";
    try {
      const runtime: BloodRuntime = await import(new URL("./index.js", document.baseURI).href);
      signal.throwIfAborted();
      const url = new URL(PROGRAMS[index], document.baseURI);
      if (web) {
        output.replaceChildren();
        await runtime.mount(output, url, { signal });
      } else {
        const result = await runtime.runWasm(url, { signal });
        if (!signal.aborted) output.textContent = result;
      }
    } catch (error) {
      if (signal.aborted) return;
      output.textContent = (error as Error).message;
    } finally {
      if (!signal.aborted) run.disabled = false;
    }
  };
}

tabs.forEach((tab, i) => { tab.onclick = () => select(i); });
select(0);
