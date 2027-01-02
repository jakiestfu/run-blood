import { pageIsland } from "./components/page.ts";
import { connectCode } from "./components/code.ts";
import "./components/search.ts";
import inline from "./inline.blood?raw";
import main from "./main.blood?raw";
import score from "../../examples/web/score.blood?raw";
import inlineProgram from "./inline.blood";
import fileProgram from "./main.blood";
import scoreProgram from "../../examples/web/score.blood";
import { progressText } from "../../packages/run-blood/src/display.js";
import type { BloodPhase } from "run-blood";

const examples = [
  { file: "", text: inline, wasm: inlineProgram },
  { file: "main.blood", text: main, wasm: fileProgram },
  { file: "score.blood", text: score, wasm: scoreProgram }
];

function html(file: string, local = false) {
  const web = file === "score.blood";
  const src = local ? "./" + file : "https://jakiestfu.github.io/run-blood/" + file;
  const body = file
    ? `${web ? '<div id="app"></div>\n  ' : ''}<script type="text/blood"${web ? ' data-mount="#app"' : ''}
    src="${src}"></script>`
    : `<script type="text/blood">
${inline.trim().replace(/^/gm, "    ")}
  </script>`;
  return `<script type="module"
  src="https://unpkg.com/run-blood@latest/dist/auto.js"></script>

<body>
  ${body}
</body>`;
}

const originals = examples.map(({ file, text }) => file ? text.trimEnd() : html(""));
const buffers = [...originals];
let index = 0;
let showingSource = false;
let controller: AbortController | undefined;
let copyTimer: number;

const home = document.querySelector<HTMLElement>("#home")!;
const element = <T extends HTMLElement = HTMLElement>(id: string) => home.querySelector<T>("#" + id)!;
const modified = () => buffers[index] !== originals[index];
const prebuilt = () => element<HTMLInputElement>("prebuilt");

function program() {
  if (index !== 0) return buffers[index];
  if (!modified()) return inline.trim();
  // Read the inline Blood block without executing any pasted HTML or JavaScript.
  const template = document.createElement("template");
  template.innerHTML = buffers[0];
  return template.content.querySelector('script[type="text/blood"]:not([src])')?.textContent.trim() ?? "";
}

function resetOutput() {
  controller?.abort();
  element("output").replaceChildren();
  element<HTMLButtonElement>("run").disabled = false;
}

function updateLinks() {
  const dirty = modified();
  const toggle = prebuilt();
  if (dirty && toggle.checked) toggle.click();
  toggle.disabled = dirty;
  element("restore").hidden = !dirty;
  const { file } = examples[index];
  const hash = index === 2 && !dirty ? "example=score" : new URLSearchParams({
    file: file || "main.blood", source: program(), mode: index === 2 ? "web" : "run"
  });
  element<HTMLAnchorElement>("edit").href = "./repl/#" + hash;
}

async function run() {
  resetOutput();
  const output = element("output");
  const button = element<HTMLButtonElement>("run");
  const { signal } = controller = new AbortController();
  const { file, wasm } = examples[index];
  const web = index === 2;
  const options = {
    signal, filename: file || "main.blood",
    onProgress(phase: BloodPhase) { if (!signal.aborted) output.textContent = progressText(phase, web); }
  };
  button.disabled = true;
  try {
    const runtime = window.RunBlood;
    const built = prebuilt().checked && !modified();
    const source = file && !modified() ? new URL(file, document.baseURI) : program();
    if (web) await runtime.mount(output, built ? wasm : source, options);
    else {
      if (!source) throw Error('Add an inline <script type="text/blood"> block.');
      const result = built ? await runtime.runWasm(wasm, options) : source instanceof URL
        ? await runtime.runFile(source, options) : await runtime.run(source, options);
      if (!signal.aborted) output.textContent = result;
    }
  } catch (error) {
    if (!signal.aborted) output.textContent = (error as Error).message;
  } finally {
    if (!signal.aborted) button.disabled = false;
  }
}

// Handle the first click even if the page is still finishing its initial scan.
home.onclick = event => {
  if ((event.target as Element).closest("#run")) void run();
};
const island = await pageIsland("#home", "the interactive example");
const source = element<HTMLTextAreaElement>("source");
const { highlight } = connectCode(source);

function open(sourceFile: boolean) {
  showingSource = sourceFile;
  const { file } = examples[index];
  source.value = file && !showingSource ? html(file, modified()) : buffers[index];
  source.scrollTo(0, 0);
  source.setSelectionRange(0, 0);
  highlight(showingSource ? "blood" : "html");
  element("copy").textContent = "Copy";
  updateLinks();
}

island.on<number>("example", next => {
  resetOutput();
  index = next;
  open(false);
});
island.on<boolean>("file", open);
prebuilt().onchange = resetOutput;
source.oninput = () => {
  buffers[index] = source.value;
  resetOutput();
  highlight(showingSource ? "blood" : "html");
  updateLinks();
};
element("restore").onclick = () => {
  buffers[index] = originals[index];
  resetOutput();
  open(showingSource);
};
element("copy").onclick = async () => {
  const copy = element("copy");
  clearTimeout(copyTimer);
  try {
    await navigator.clipboard.writeText(source.value);
    copy.textContent = "Copied";
  } catch {
    source.select();
    copy.textContent = "Selected";
  }
  copyTimer = window.setTimeout(() => { copy.textContent = "Copy"; }, 2000);
};
home.onkeydown = event => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    element("run").click();
  }
  const active = event.target as HTMLElement;
  if (active.role !== "tab") return;
  const tabs = home.querySelectorAll<HTMLElement>('[role="tab"]');
  const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs[tabs.length - 1]
    : ["ArrowLeft", "ArrowRight"].includes(event.key) ? [...tabs].find(t => t !== active) : null;
  if (next) { event.preventDefault(); next.click(); next.focus(); }
};
open(false);
