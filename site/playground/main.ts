import { showError, showTests } from "../../src/display.js";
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

// Edits during execution supersede the old result. Only one worker runs at a time.
let revision = 0;
let timer: number;
let busy = false;
let pending = false;

async function run() {
  clearTimeout(timer);
  if (busy) {
    pending = true;
    return;
  }
  busy = true;
  const current = revision;
  status.textContent = "running…";
  output.replaceChildren();
  output.classList.remove("blood-error");
  const start = performance.now();
  try {
    if (mode.value === "test") {
      const result = await window.BloodInline.test(source.value);
      if (current === revision) showTests(output, result);
    } else {
      const result = await window.BloodInline.run(source.value);
      if (current === revision) output.textContent = result;
    }
  } catch (error) {
    if (current === revision) showError(output, error);
  } finally {
    if (current === revision) {
      status.textContent = output.classList.contains("blood-error") ? "failed" : `done · ${Math.round(performance.now() - start)} ms`;
    }
    busy = false;
    if (pending) {
      pending = false;
      void run();
    }
  }
}

function changed() {
  revision++;
  pending = false;
  clearTimeout(timer);
  status.textContent = live.checked ? "waiting…" : "paused";
  notice.textContent = "";
  if (live.checked) timer = window.setTimeout(run, 450);
}

function loadExample() {
  const item = examples[example.selectedIndex];
  source.value = item.source;
  mode.value = item.tests ? "test" : "run";
  highlight();
  changed();
  if (live.checked) void run();
  else output.replaceChildren();
}

source.addEventListener("scroll", syncScroll);
source.addEventListener("input", () => { highlight(); changed(); });
live.addEventListener("change", changed);
mode.addEventListener("change", changed);
example.addEventListener("change", loadExample);
document.querySelector("#run")!.addEventListener("click", run);
document.addEventListener("keydown", event => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void run();
  }
});

async function copy(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text);
    notice.textContent = message;
  } catch {
    window.prompt("Copy this text", text);
  }
}

document.querySelector("#share")!.addEventListener("click", () => {
  const url = new URL(location.href);
  url.hash = new URLSearchParams({ mode: mode.value, source: source.value }).toString();
  void copy(url.href, "Link copied. Anyone with the link can read your code.");
});
document.querySelector("#copy")!.addEventListener("click", () => {
  // Don't allow source to break out of the HTML raw-text element.
  if (/<\/?script\b|<!--/i.test(source.value)) {
    notice.textContent = "This source contains HTML script delimiters. Download it and use src instead.";
    return;
  }
  const html = `<!doctype html>
<meta charset="utf-8">
<title>Blood Script</title>
<script defer src="https://jakiestfu.github.io/blood-script/blood.js"></script>
<body>
<script type="text/blood"${mode.value === "test" ? " data-test" : ""}>
${source.value}
</script>
</body>`;
  void copy(html, "HTML copied.");
});
document.querySelector("#download")!.addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([source.value], { type: "text/plain;charset=utf-8" }));
  link.download = "main.blood";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

function openLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has("source")) {
    example.selectedIndex = 0;
    return loadExample();
  }
  live.checked = false;
  source.value = params.get("source")!;
  mode.value = params.get("mode") === "test" ? "test" : "run";
  if (example.length === examples.length) {
    const shared = new Option("Shared code");
    shared.disabled = true;
    example.add(shared);
  }
  example.selectedIndex = examples.length;
  highlight();
  changed();
  output.textContent = "Review this shared source, then press run.";
}

examples.forEach(item => example.add(new Option(item.name)));
window.addEventListener("hashchange", openLink);
window.addEventListener("DOMContentLoaded", openLink);
