import { progressText } from "../packages/run-blood/src/display.js";
import type { BloodPhase, BloodRuntime } from "../packages/run-blood/src/index.js";
import { fetchSource } from "../packages/run-blood/src/source.js";

declare const FILE_SOURCE: string;
declare const PROGRAMS: string[];
const tabs = document.querySelectorAll<HTMLButtonElement>(".bar [aria-pressed]");
const snippets = document.querySelectorAll<HTMLElement>("code [data-snippet]");
const loader = document.querySelector("#loader")!;
const copy = document.querySelector<HTMLButtonElement>("#copy")!;
const run = document.querySelector<HTMLButtonElement>("#run")!;
const prebuilt = document.querySelector<HTMLInputElement>("#prebuilt")!;
const cost = document.querySelector("#cost")!;
const edit = document.querySelector<HTMLAnchorElement>("#edit")!;
const file = document.querySelector<HTMLAnchorElement>("#file")!;
const output = document.querySelector<HTMLElement>("#output")!;
let controller: AbortController | undefined;
let copyTimer: number;

function resetOutput() {
  controller?.abort();
  output.replaceChildren();
  run.disabled = false;
}

const downloadNote = cost.textContent;
prebuilt.onchange = () => {
  resetOutput();
  cost.textContent = prebuilt.checked ? "Built with run-blood/build." : downloadNote;
};

function select(index: number) {
  resetOutput();
  tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", String(i === index)));
  snippets.forEach((snippet, i) => { snippet.hidden = i !== index; });
  const snippet = snippets[index];
  const html = loader.textContent + snippet.textContent;
  const tag = new DOMParser().parseFromString(html, "text/html").querySelector<HTMLScriptElement>('script[type="text/blood"]')!;
  const name = tag.src.split("/").pop()!;
  const web = tag.hasAttribute("data-mount");
  const source = tag.text.trim().replace(/^  /gm, "");
  file.hidden = !name;
  file.textContent = name;
  file.href = name;
  edit.hash = web ? "example=score" : new URLSearchParams({
    file: name || "main.blood", source: name ? FILE_SOURCE : source
  }).toString();
  copy.textContent = "Copy";
  copy.onclick = async () => {
    window.clearTimeout(copyTimer);
    try {
      await navigator.clipboard.writeText(html);
      copy.textContent = "Copied";
    } catch {
      window.getSelection()?.selectAllChildren(snippet.parentElement!);
      copy.textContent = "Selected";
    }
    copyTimer = window.setTimeout(() => { copy.textContent = "Copy"; }, 2000);
  };
  run.onclick = async () => {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    run.disabled = true;
    output.textContent = "Loading…";
    const options = {
      signal,
      onProgress(phase: BloodPhase) {
        if (!signal.aborted) output.textContent = progressText(phase, web);
      }
    };
    try {
      const runtime: BloodRuntime = await import(new URL("./index.js", document.baseURI).href);
      signal.throwIfAborted();
      let program: string | URL = source;
      if (prebuilt.checked) program = new URL(PROGRAMS[index], document.baseURI);
      else if (name) program = await fetchSource(new URL(name, document.baseURI), name, signal);
      signal.throwIfAborted();
      if (web) {
        await runtime.mount(output, program, { ...options, filename: name });
      } else {
        const result = program instanceof URL ? await runtime.runWasm(program, options)
          : await runtime.run(program, { ...options, filename: name || "main.blood" });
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
