import { isWebApp } from "../../packages/run-blood/src/entry.js";
import type { BloodError } from "../../packages/run-blood/src/index.js";
import { showError, showTests } from "../../packages/run-blood/src/display.js";
import { examples } from "./examples.ts";

const source = document.querySelector("textarea")!;
const syntax = document.querySelector("#syntax")!;
const lines = document.querySelector("#lines")!;
const example = document.querySelector<HTMLSelectElement>("#example")!;
const mode = document.querySelector<HTMLSelectElement>("#mode")!;
const live = document.querySelector<HTMLInputElement>("#live")!;
const output = document.querySelector<HTMLElement>("#output")!;
const status = document.querySelector("#status")!;
const notice = document.querySelector("#notice")!;
const expand = document.querySelector<HTMLAnchorElement>("#expand")!;
const embedded = new URLSearchParams(location.search).has("embed");
document.body.classList.toggle("embedded", embedded);

const workspace = document.querySelector<HTMLElement>(".workspace")!;
const divider = document.querySelector<HTMLElement>('[role="separator"]')!;
const stacked = matchMedia("(width < 48rem)");
function resize(percent: number) {
  const split = Math.max(20, Math.min(80, Math.round(percent)));
  workspace.style.setProperty("--split", split + "%");
  divider.setAttribute("aria-valuenow", String(split));
  divider.setAttribute("aria-orientation", stacked.matches ? "horizontal" : "vertical");
}
resize(55);
stacked.addEventListener("change", () => resize(55));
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

function highlight() {
  const text = source.value + "\n";
  lines.textContent = Array.from({ length: text.split("\n").length - 1 }, (_, i) => i + 1).join("\n");
  const tokens = /(?<comment>\/\/[^\n]*)|(?<string>"(?:[^"\\\n]|\\.)*")|(?<keyword>\b(?:namespace|pub|fn|test|assert|let|for|in|if|else|return|needs|fails|try|catch|mut|while|match)\b)|(?<type>\b(?:[ui]\d+|f\d+|str|bool|Vec|true|false)\b)|(?<number>\b\d+(?:[iu]\d+)?\b)/g;
  syntax.replaceChildren();
  let pos = 0;
  for (const match of text.matchAll(tokens)) {
    const span = document.createElement("span");
    span.className = Object.keys(match.groups!).find(key => match.groups![key])!;
    span.textContent = match[0];
    syntax.append(text.slice(pos, match.index), span);
    pos = match.index + match[0].length;
  }
  syntax.append(text.slice(pos));
  syncScroll();
}

const runButton = document.querySelector<HTMLButtonElement>("#run")!;
const filename = document.querySelector("#filename")!;
const picker = document.querySelector<HTMLInputElement>("#file")!;
let active: AbortController | undefined;
let timer: number;
let revision = 0;

function stop() {
  clearTimeout(timer);
  active?.abort();
  active = undefined;
  runButton.textContent = "run";
  status.textContent = "stopped";
}

function showDiagnostic(error: unknown) {
  const location = (error as BloodError)?.location;
  if (!location) return showError(output, error);
  const jump = document.createElement("button");
  jump.type = "button";
  jump.title = "Jump to source";
  showError(jump, error);
  output.classList.add("blood-error");
  output.replaceChildren(jump);
  jump.addEventListener("click", () => {
    source.focus();
    source.setSelectionRange(location.start, location.end);
    const height = parseFloat(getComputedStyle(source).lineHeight);
    source.scrollTop = (location.line - 1) * height - source.clientHeight / 2;
    syncScroll();
  });
}

async function run() {
  stop();
  const controller = new AbortController();
  active = controller;
  const options = { signal: controller.signal, filename: filename.textContent };
  let interactive = false;
  runButton.textContent = "stop";
  status.textContent = "running…";
  output.replaceChildren();
  output.classList.remove("blood-error");
  const start = performance.now();
  try {
    if (mode.value === "web") {
      await window.RunBlood.mount(output, source.value, {
        ...options,
        onError(error) {
          if (active !== controller) return;
          stop();
          status.textContent = "failed";
          showDiagnostic(error);
        }
      });
      if (active === controller) {
        interactive = true;
        status.textContent = "web preview";
      }
      return;
    }
    const execute = mode.value === "test" ? window.RunBlood.test : window.RunBlood.run;
    const result = await execute(source.value, options);
    if (active !== controller) return;
    if (typeof result === "string") output.textContent = result;
    else showTests(output, result);
  } catch (error) {
    if (active === controller) showDiagnostic(error);
  } finally {
    if (active === controller && !interactive) {
      status.textContent = output.classList.contains("blood-error") ? "failed" : `done · ${Math.round(performance.now() - start)} ms`;
      active = undefined;
      runButton.textContent = "run";
    }
  }
}

function changed() {
  revision++;
  stop();
  output.replaceChildren();
  output.classList.remove("blood-error");
  status.textContent = live.checked ? "waiting…" : "paused";
  notice.textContent = "";
  if (embedded) expand.href = shareURL().href;
  if (live.checked) timer = window.setTimeout(run, 450);
}

function loadExample() {
  const item = examples[example.selectedIndex];
  filename.textContent = (item.web ? item.id : "main") + ".blood";
  source.value = item.source;
  mode.value = item.web ? "web" : item.tests ? "test" : "run";
  highlight();
  changed();
  if (live.checked) void run();
}

function review(text: string, name: string, label: "Local file" | "Shared code", selected: string) {
  live.checked = false;
  filename.textContent = name;
  source.value = text;
  mode.value = selected;
  if (example.length > examples.length) example.remove(examples.length);
  const custom = new Option(label);
  custom.disabled = true;
  example.add(custom);
  example.selectedIndex = examples.length;
  highlight();
  changed();
  output.textContent = `Review this ${label === "Local file" ? "local file" : "shared source"}, then press run.`;
}

async function openFile(file: File) {
  if (!/\.blood$/i.test(file.name) || file.size > 65536) {
    notice.textContent = "Choose a .blood file up to 64 KiB.";
    return;
  }
  const current = ++revision;
  try {
    const text = await file.text();
    if (current !== revision) return;
    if (!text.trim() || text.includes("\0")) {
      notice.textContent = "Choose a nonempty Blood file without NUL bytes.";
      return;
    }
    const selected = /(?:^|[._-])tests?\.blood$/i.test(file.name) ? "test"
      : isWebApp(text) ? "web" : "run";
    review(text, file.name, "Local file", selected);
  } catch {
    notice.textContent = "Could not read this file.";
  }
}

document.querySelector("#open")!.addEventListener("click", () => picker.click());
picker.addEventListener("change", () => {
  const file = picker.files?.[0];
  picker.value = "";
  if (file) void openFile(file);
});
source.addEventListener("dragover", event => {
  if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
});
source.addEventListener("drop", event => {
  const file = event.dataTransfer?.files[0];
  if (!file) return;
  event.preventDefault();
  void openFile(file);
});

source.addEventListener("scroll", syncScroll);
source.addEventListener("input", () => {
  if (mode.value === "run" && isWebApp(source.value)) mode.value = "web";
  highlight();
  changed();
});
live.addEventListener("change", changed);
mode.addEventListener("change", changed);
example.addEventListener("change", loadExample);
runButton.addEventListener("click", () => {
  if (active) stop();
  else void run();
});
document.addEventListener("keydown", event => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void run();
  } else if (event.key === "Escape" && active) stop();
});

let noticeTimer: number;
async function copy(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text);
    notice.textContent = message;
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => { notice.textContent = ""; }, 4000);
  } catch {
    window.prompt("Copy this text", text);
  }
}

// Only our built-in examples run automatically. A custom fragment is data.
function shareURL(embed = false) {
  const url = new URL(location.href);
  url.search = embed ? "?embed" : "";
  const item = examples[example.selectedIndex];
  url.hash = item?.source === source.value && mode.value === (item.web ? "web" : item.tests ? "test" : "run")
    ? "example=" + item.id
    : new URLSearchParams({ mode: mode.value, file: filename.textContent, source: source.value }).toString();
  return url;
}

document.querySelector("#share")!.addEventListener("click", () => {
  const url = shareURL();
  history.replaceState(null, "", url);
  void copy(url.href, "Link copied. Anyone with the link can read your code.");
});
document.querySelector("#embed")!.addEventListener("click", () => {
  const frame = document.createElement("iframe");
  frame.title = "Run Blood REPL";
  frame.loading = "lazy";
  frame.style.cssText = "width:100%;height:480px;border:0";
  frame.src = shareURL(true).href;
  void copy(frame.outerHTML, "Embed copied. Paste the iframe into your page.");
});
document.querySelector("#copy")!.addEventListener("click", () => {
  // Don't allow source to break out of the HTML raw-text element.
  if (/<\/?script\b|<!--/i.test(source.value)) {
    notice.textContent = "This source contains HTML script delimiters. Download it and use src instead.";
    return;
  }
  const web = mode.value === "web";
  const attributes = web ? ' data-mount="#app"' : mode.value === "test" ? " data-test" : "";
  const html = `<!doctype html>
<meta charset="utf-8">
<title>Run Blood</title>
<script type="module" src="https://jakiestfu.github.io/run-blood/auto.js"></script>
<body>
${web ? '<div id="app"></div>\n' : ""}<script type="text/blood"${attributes}>
${source.value}
</script>
</body>`;
  void copy(html, "HTML copied.");
});
document.querySelector("#download")!.addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([source.value], { type: "text/plain;charset=utf-8" }));
  link.download = filename.textContent;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

function openLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has("source")) {
    example.selectedIndex = Math.max(0, examples.findIndex(item => item.id === params.get("example")));
    live.checked = true;
    return loadExample();
  }
  const selected = params.get("mode");
  const name = params.get("file") ?? "";
  review(params.get("source")!, /^[\p{L}\p{N} _.-]{1,200}\.blood$/iu.test(name) ? name : "main.blood",
    "Shared code", selected === "web" || selected === "test" ? selected : "run");
}

examples.forEach(item => example.add(new Option(item.name)));
window.addEventListener("hashchange", openLink);
window.addEventListener("DOMContentLoaded", openLink);
