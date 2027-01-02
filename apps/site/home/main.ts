import { scrollTabs } from "../../../packages/run-blood/src/tabs.js";
import { pageIsland } from "../components/page.ts";
import "../components/search.ts";
import inline from "./examples/inline.blood?raw";
import main from "./examples/main.blood?raw";
import score from "../../../examples/web/score.blood?raw";
import inlineProgram from "./examples/inline.blood";
import fileProgram from "./examples/main.blood";
import scoreProgram from "../../../examples/web/score.blood";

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
let copyTimer: number;

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.querySelector<T>("#" + id)!;
const home = element("home");
const cost = element("cost");
const buildLabel = cost.textContent;
const modified = () => buffers[index] !== originals[index];
await customElements.whenDefined("blood-repl");
const repl = document.querySelector("blood-repl")!;

function program() {
  if (index !== 0) return buffers[index];
  if (!modified()) return inline.trim();
  // Read the inline Blood block without executing any pasted HTML or JavaScript.
  const template = document.createElement("template");
  template.innerHTML = buffers[0];
  return template.content.querySelector('script[type="text/blood"]:not([src])')?.textContent.trim() ?? "";
}

function updateLinks() {
  const dirty = modified();
  cost.textContent = dirty ? "First run downloads ~44 MiB" : buildLabel;
  element("restore").hidden = !dirty;
  const { file } = examples[index];
  const hash = index === 2 && !dirty ? "example=score" : new URLSearchParams({
    file: file || "main.blood", source: program(), mode: index === 2 ? "web" : "run"
  });
  element<HTMLAnchorElement>("edit").href = "./repl/#" + hash;
}

function open() {
  const { file } = examples[index];
  repl.mode = index === 2 ? "web" : "run";
  repl.files = file ? { "index.html": html(file, modified()), [file]: buffers[index] } : { "index.html": buffers[index] };
  element("copy").textContent = "Copy";
  updateLinks();
}

repl.addEventListener("blood:edit", () => {
  buffers[index] = repl.source;
  updateLinks();
});
repl.addEventListener("blood:tab", () => {
  element("copy").textContent = "Copy";
  const { file } = examples[index];
  if (file && repl.activeFile === "index.html" && repl.files["index.html"] !== html(file, modified())) open();
});
element("restore").onclick = () => {
  buffers[index] = originals[index];
  const active = repl.activeFile;
  open();
  repl.activeFile = active;
};
element("copy").onclick = async () => {
  const copy = element("copy");
  clearTimeout(copyTimer);
  try {
    await navigator.clipboard.writeText(repl.files[repl.activeFile]);
    copy.textContent = "Copied";
  } catch {
    window.prompt("Copy source", repl.files[repl.activeFile]);
  }
  copyTimer = window.setTimeout(() => { copy.textContent = "Copy"; }, 2000);
};
open();
const island = await pageIsland("#home", "the interactive example");
const button = element<HTMLButtonElement>("run");
repl.addEventListener("blood:status", () => { button.textContent = repl.running ? "Stop" : "Run"; });
button.onclick = () => {
  if (repl.running) return repl.stop();
  const { file, wasm } = examples[index];
  const input = modified() ? program() : wasm;
  if (!input) return repl.stop("failed", 'Add an inline <script type="text/blood"> block.');
  void repl.run({ filename: file || "main.blood" }, input).catch(() => {});
};
const strip = home.querySelector<HTMLElement>(".examples")!;
const scroll = scrollTabs(strip);
island.on<number>("example", next => {
  scroll.reveal(strip.querySelectorAll("button")[next]);
  index = next;
  open();
});
home.parentElement!.onkeydown = event => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    element("run").click();
  }
  if (event.key === "Escape" && repl.running) repl.stop();
};
home.dataset.ready = "";

window.addEventListener("pointerdown", async event => {
  if (event.button || (event.target as Element).closest(".example, a, button, dialog") ||
      matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try {
    const { splash } = await import("./background.ts");
    splash(event.clientX, event.clientY);
  } catch (error) {
    console.warn("Could not load the ink background", error);
  }
});
