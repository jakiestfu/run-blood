import { isWebApp } from "../../packages/run-blood/src/entry.js";
import type { BloodError, BloodPhase } from "../../packages/run-blood/src/index.js";
import { showError, showTests } from "../../packages/run-blood/src/display.js";
import { checkFiles, chooseEntry, detectMode, githubFiles, sharedFiles, type FileSource } from "./project.ts";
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
const query = new URLSearchParams(location.search);
const embedded = query.has("embed");
const layout = embedded ? query.get("layout") : null;
source.readOnly = embedded && query.has("readonly");
document.body.classList.toggle("readonly", source.readOnly);
document.body.classList.toggle("embedded", embedded);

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

const worker = new Worker("./highlight.js");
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

const runButton = document.querySelector<HTMLButtonElement>("#run")!;
const tabs = document.querySelector("#tabs")!;
let files: FileSource[] = [["main.blood", ""]];
let selected = 0;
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
    const index = files.findIndex(([name]) => name === location.filename);
    if (index >= 0 && index !== selected) selectFile(index);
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
  const project = window.RunBlood.createProject(Object.fromEntries(files), files[0][0]);
  const options = {
    signal: controller.signal,
    onProgress(phase: BloodPhase) {
      if (active === controller) status.textContent = phase + "…";
    }
  };
  let interactive = false;
  runButton.textContent = "stop";
  status.textContent = "preparing…";
  output.replaceChildren();
  output.classList.remove("blood-error");
  const start = performance.now();
  try {
    if (mode.value === "web") {
      await project.mount(output, {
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
        status.textContent = "mounted";
      }
      return;
    }
    const result = mode.value === "test" ? await project.test(options) : await project.run(options);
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

function selectFile(index: number) {
  selected = index;
  source.value = files[index][1];
  source.scrollTop = source.scrollLeft = 0;
  tabs.replaceChildren(...files.map(([name], i) => {
    const tab = document.createElement("button");
    tab.textContent = name;
    tab.setAttribute("aria-pressed", String(i === selected));
    if (i === selected) tab.id = "filename";
    if (!i && files.length > 1) tab.dataset.entry = "";
    tab.title = (i ? "Library" : "Entry point") + " · " + (i === selected ? "File settings" : "Switch file");
    tab.onclick = () => {
      if (i !== selected) selectFile(i);
      else if (!source.readOnly) fileDialog("edit");
    };
    return tab;
  }));
  tabs.children[index].scrollIntoView({ block: "nearest", inline: "nearest" });
  highlight();
  if (embedded) expand.href = shareURL().href;
}

function loadExample() {
  const item = examples[example.selectedIndex];
  files = [[(item.web ? item.id : "main") + ".blood", item.source]];
  mode.value = item.web ? "web" : item.tests ? "test" : "run";
  selectFile(0);
  changed();
  if (live.checked) void run();
}

function review(project: FileSource[], label: string, selectedMode = detectMode(project[0]), index = 0) {
  live.checked = false;
  files = project;
  mode.value = selectedMode;
  if (example.length > examples.length) example.remove(examples.length);
  const custom = new Option(label);
  custom.disabled = true;
  example.add(custom);
  example.selectedIndex = examples.length;
  selectFile(files[index] ? index : 0);
  changed();
  const origin = label === "Local file" ? "local file" : label === "GitHub" ? "GitHub import" : "shared source";
  output.textContent = `Review this ${origin}, then press run.`;
}

async function openProject(load: () => Promise<FileSource[]>, label: string) {
  const current = ++revision;
  stop();
  live.checked = false;
  status.textContent = "opening…";
  try {
    const project = await load();
    if (current === revision) review(project, label);
  } catch (error) {
    if (current !== revision) return;
    status.textContent = "paused";
    notice.textContent = (error as Error).message;
  }
}

function localFiles(list: FileList) {
  const local = Array.from(list);
  if (!local.length) return;
  void openProject(async () => {
    if (local.length > 64 || local.some(file => file.size > 65536)) throw Error("Choose up to 64 files of at most 64 KiB each.");
    return chooseEntry(await Promise.all(local.map(async (file): Promise<FileSource> => [file.name, await file.text()])));
  }, "Local file");
}

function fileDialog(action: "add" | "edit" | "github") {
  const dialog = document.querySelector("dialog")!;
  const form = dialog.querySelector("form")!;
  const input = form.querySelector<HTMLInputElement>("#value")!;
  const entry = form.querySelector<HTMLInputElement>("#entry")!;
  const remove = form.querySelector<HTMLButtonElement>("#remove")!;
  const error = form.querySelector("#form-error")!;
  const edit = action === "edit";
  const github = action === "github";
  input.type = github ? "url" : "text";
  input.value = edit ? files[selected][0] : "";
  input.placeholder = github ? "https://github.com/…" : "math.blood";
  form.querySelector("label")!.textContent = github ? "Import a GitHub file or Gist" : edit ? "File settings" : "New file";
  form.querySelector('[type="submit"]')!.textContent = github ? "Import" : edit ? "Save" : "Add";
  entry.checked = edit && !selected;
  form.querySelector<HTMLElement>("#entry-label")!.hidden = github || entry.checked;
  remove.hidden = !edit || files.length < 2;
  error.textContent = "";
  remove.onclick = () => {
    if (!confirm("Delete " + files[selected][0] + " from the project?")) return;
    files.splice(selected, 1);
    if (!selected) mode.value = detectMode(files[0]);
    dialog.close();
    selectFile(0);
    changed();
  };
  form.querySelector<HTMLButtonElement>("#cancel")!.onclick = () => dialog.close();
  form.onsubmit = event => {
    event.preventDefault();
    if (github) {
      dialog.close();
      void openProject(() => githubFiles(input.value), "GitHub");
      return;
    }
    const project = files.slice();
    const value = input.value.trim();
    const name = /\.blood$/i.test(value) ? value : value + ".blood";
    const index = edit ? selected : files.length;
    project[index] = [name, edit ? files[index][1] : ""];
    try { checkFiles(project, true); }
    catch (e) { error.textContent = (e as Error).message; return; }
    if (entry.checked && index) {
      project.unshift(...project.splice(index, 1));
      mode.value = detectMode(project[0]);
    }
    files = project;
    dialog.close();
    selectFile(entry.checked ? 0 : index);
    changed();
    source.focus();
  };
  dialog.showModal();
  input.select();
}

document.querySelector("#add")!.addEventListener("click", () => fileDialog("add"));
document.querySelector("#github")!.addEventListener("click", () => fileDialog("github"));
document.querySelector("#open")!.addEventListener("click", () => picker.click());
picker.addEventListener("change", () => {
  if (picker.files) localFiles(picker.files);
  picker.value = "";
});
source.addEventListener("dragover", event => {
  if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
});
source.addEventListener("drop", event => {
  if (source.readOnly || !event.dataTransfer?.files.length) return;
  event.preventDefault();
  localFiles(event.dataTransfer.files);
});

source.addEventListener("scroll", syncScroll);
source.addEventListener("input", () => {
  files[selected][1] = source.value;
  if (!selected && mode.value === "run" && isWebApp(source.value)) mode.value = "web";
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
  if (document.querySelector("dialog[open]")) return;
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
  if (item?.source === files[0][1] && files.length === 1 && mode.value === (item.web ? "web" : item.tests ? "test" : "run")) {
    url.hash = "example=" + item.id;
  } else {
    const params = new URLSearchParams({ mode: mode.value });
    for (const [name, text] of files) {
      params.append("file", name);
      params.append("source", text);
    }
    if (selected) params.set("tab", String(selected));
    url.hash = params.toString();
  }
  return url;
}

document.querySelector("#share")!.addEventListener("click", () => {
  try { checkFiles(files, true); }
  catch (error) { notice.textContent = (error as Error).message; return; }
  const url = shareURL();
  history.replaceState(null, "", url);
  void copy(url.href, "Link copied. Anyone with the link can read your code.");
});
const embedDialog = document.querySelector<HTMLDialogElement>("#embed-options")!;
const embedForm = embedDialog.querySelector("form")!;
const embedLayout = embedForm.querySelector("select")!;
const paused = embedForm.querySelector<HTMLInputElement>("[name=paused]")!;
const readOnly = embedForm.querySelector<HTMLInputElement>("[name=readonly]")!;
function updateEmbedOptions() {
  readOnly.disabled = embedLayout.value === "output";
}
embedLayout.onchange = updateEmbedOptions;
embedForm.querySelector("button")!.onclick = () => embedDialog.close();
document.querySelector("#embed")!.addEventListener("click", () => {
  try { checkFiles(files, true); }
  catch (error) { notice.textContent = (error as Error).message; return; }
  const custom = !shareURL().hash.startsWith("#example=");
  embedForm.reset();
  paused.checked = paused.disabled = custom;
  embedLayout.querySelector<HTMLOptionElement>("[value=output]")!.disabled = custom;
  embedForm.querySelector("p")!.textContent = custom
    ? "Readers see your source and press Run to start. Anyone with the iframe can read the code."
    : "This example runs in the reader’s browser. Responsive layout stacks the panes on small screens.";
  updateEmbedOptions();
  embedDialog.showModal();
});
embedForm.onsubmit = event => {
  event.preventDefault();
  const url = shareURL(true);
  if (embedLayout.value !== "auto") url.searchParams.set("layout", embedLayout.value);
  if (readOnly.checked && !readOnly.disabled) url.searchParams.set("readonly", "1");
  if (paused.checked && !paused.disabled) url.searchParams.set("paused", "1");
  const height = embedForm.querySelector<HTMLInputElement>("[name=height]")!.valueAsNumber;
  const frame = document.createElement("iframe");
  frame.title = "Run Blood REPL";
  frame.loading = "lazy";
  frame.style.cssText = `width:100%;height:${height}px;border:0`;
  frame.src = url.href;
  embedDialog.close();
  void copy(frame.outerHTML, "Embed copied. Paste the iframe into your page.");
};
document.querySelector("#copy")!.addEventListener("click", () => {
  // Don't allow source to break out of the HTML raw-text element.
  if (files.some(([, text]) => /<\/?script\b|<!--/i.test(text))) {
    notice.textContent = "This source contains HTML script delimiters. Download it and use src instead.";
    return;
  }
  const web = mode.value === "web";
  const attributes = web ? ' data-mount="#app"' : mode.value === "test" ? " data-test" : "";
  const libraries = files.slice(1).map(([, text]) => `<script type="text/blood" data-library>\n${text}\n</script>\n`).join("");
  const html = `<!doctype html>
<meta charset="utf-8">
<title>Run Blood</title>
<script type="module" src="https://unpkg.com/run-blood@latest/dist/auto.js"></script>
<body>
${web ? '<div id="app"></div>\n' : ""}${libraries}<script type="text/blood"${attributes}>
${files[0][1]}
</script>
</body>`;
  void copy(html, "HTML copied.");
});
document.querySelector("#download")!.addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([source.value], { type: "text/plain;charset=utf-8" }));
  link.download = files[selected][0];
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

function openLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  const custom = params.has("source") || params.has("github");
  // Shared programs must remain visible for review before execution.
  document.body.classList.toggle("output-only", layout === "output" && !custom);
  if (!params.has("source") && params.has("github")) {
    void openProject(() => githubFiles(params.get("github")!), "GitHub");
    return;
  }
  if (!params.has("source")) {
    example.selectedIndex = Math.max(0, examples.findIndex(item => item.id === params.get("example")));
    live.checked = !(embedded && query.has("paused"));
    return loadExample();
  }
  const selected = params.get("mode");
  try {
    review(sharedFiles(params), "Shared code", selected === "web" || selected === "test" ? selected : "run",
      Number(params.get("tab")));
  } catch (error) {
    stop();
    live.checked = false;
    notice.textContent = (error as Error).message;
  }
}

examples.forEach(item => example.add(new Option(item.name)));
window.addEventListener("hashchange", openLink);
window.addEventListener("DOMContentLoaded", openLink);
