import { pageIsland } from "./components/page.ts";
import "./components/search.ts";
import inline from "./inline.blood?raw";
import inlineProgram from "./inline.blood";
import fileProgram from "./main.blood";
import scoreProgram from "../../examples/web/score.blood";
import { progressText } from "../../packages/run-blood/src/display.js";
import type { BloodPhase } from "run-blood";

const programs = [inlineProgram, fileProgram, scoreProgram];
const home = document.querySelector<HTMLElement>("#home")!;
let controller: AbortController | undefined;
let copyTimer: number;

function reset() {
  controller?.abort();
  home.querySelector("#output")!.replaceChildren();
  home.querySelector<HTMLButtonElement>("#run")!.disabled = false;
}

home.onchange = reset;
home.onclick = async event => {
  const button = (event.target as Element).closest("button");
  if (!button) return;
  if (button.hasAttribute("aria-pressed")) return reset();
  const code = home.querySelector("code")!;
  if (button.id === "copy") {
    clearTimeout(copyTimer);
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = "Copied";
    } catch {
      window.getSelection()?.selectAllChildren(code);
      button.textContent = "Selected";
    }
    copyTimer = window.setTimeout(() => { button.textContent = "Copy"; }, 2000);
    return;
  }
  if (button.id !== "run") return;
  reset();
  const output = home.querySelector<HTMLElement>("#output")!;
  const { signal } = controller = new AbortController();
  const index = Number(button.dataset.tab);
  const filename = button.dataset.file!;
  const web = button.hasAttribute("data-web");
  const options = {
    signal, filename: filename || "main.blood",
    onProgress(phase: BloodPhase) { if (!signal.aborted) output.textContent = progressText(phase, web); }
  };
  button.disabled = true;
  try {
    const runtime = window.RunBlood;
    const prebuilt = home.querySelector<HTMLInputElement>("#prebuilt")!.checked;
    const wasm = programs[index];
    if (web) {
      const source = prebuilt ? wasm : new URL(filename, document.baseURI);
      await runtime.mount(output, source, options);
    } else {
      const result = prebuilt ? await runtime.runWasm(wasm, options) : filename
        ? await runtime.runFile(filename, options)
        : await runtime.run(inline.trim(), options);
      if (!signal.aborted) output.textContent = result;
    }
  } catch (error) {
    if (!signal.aborted) output.textContent = (error as Error).message;
  } finally {
    if (!signal.aborted) button.disabled = false;
  }
};

// Attach delegated handlers before the first render can expose the Run button.
await pageIsland("#home", "the interactive example");
