import { pageIsland } from "../components/page.ts";
import "../components/search.ts";
import { isWebApp } from "../../../packages/run-blood/src/entry.js";
import type { BloodError, BloodPhase } from "run-blood";
import { showError, showTests } from "../../../packages/run-blood/src/display.js";
import { checkFiles, chooseEntry, detectMode, githubFiles, sharedFiles, type FileSource } from "./project.ts";
import { connectEditor } from "./browser.ts";
import score from "../../../examples/web/score.blood?raw";

declare const COUNTER_SOURCE: string;
const sources = import.meta.glob<string>("./examples/*.blood", { query: "?raw", import: "default", eager: true });
function exampleSource(id: string) {
  if (id === "counter") return COUNTER_SOURCE;
  if (id === "score") return score;
  return sources["./examples/" + id + ".blood"]?.trimEnd();
}

// The editor owns the controls and tab selection. Source buffers stay in
// the browser so typing does not copy a whole project through Wasm.
const editor = await pageIsland("#editor", "the editor");
function change(input: HTMLSelectElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
function progress(text: string) {
  editor.send("progress", { text, running: Boolean(active) });
}

const source = document.querySelector("textarea")!;
const example = document.querySelector<HTMLSelectElement>("#example")!;
const mode = document.querySelector<HTMLSelectElement>("#mode")!;
const live = () => document.querySelector<HTMLInputElement>("#live")!;
const output = document.querySelector<HTMLElement>("#output")!;
const notice = document.querySelector("#notice")!;
const expand = document.querySelector<HTMLAnchorElement>("#expand")!;
const query = new URLSearchParams(location.search);
const embedded = query.has("embed");
const layout = embedded ? query.get("layout") : null;
source.readOnly = embedded && query.has("readonly");
document.body.classList.toggle("readonly", source.readOnly);
document.body.classList.toggle("embedded", embedded);

const { highlight, syncScroll } = connectEditor(source, layout);
const tabs = document.querySelector<HTMLElement>("#tabs")!;
let files: FileSource[] = [["main.blood", ""]];
function selected() {
  return Array.from(tabs.children).indexOf(tabs.querySelector("#filename")!);
}
const picker = document.querySelector<HTMLInputElement>("#file")!;
let active: AbortController | undefined;
let timer: number;
let revision = 0;

function stop(status = "stopped") {
  clearTimeout(timer);
  active?.abort();
  active = undefined;
  if (status) progress(status);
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
    if (index >= 0 && index !== selected()) {
      tabs.querySelectorAll("button")[index].click();
    }
    source.focus();
    source.setSelectionRange(location.start, location.end);
    const height = parseFloat(getComputedStyle(source).lineHeight);
    source.scrollTop = (location.line - 1) * height - source.clientHeight / 2;
    syncScroll();
  });
}

async function run() {
  stop("");
  const controller = new AbortController();
  active = controller;
  const project = window.RunBlood.createProject(Object.fromEntries(files), files[0][0]);
  const options = {
    signal: controller.signal,
    onProgress(phase: BloodPhase) {
      if (active === controller) progress(phase + "…");
    }
  };
  let interactive = false;
  progress("preparing…");
  output.replaceChildren();
  output.classList.remove("blood-error");
  const start = performance.now();
  try {
    if (mode.value === "web") {
      await project.mount(output, {
        ...options,
        onError(error) {
          if (active !== controller) return;
          stop("failed");
          showDiagnostic(error);
        }
      });
      if (active === controller) {
        interactive = true;
        progress("mounted");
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
      active = undefined;
      progress(output.classList.contains("blood-error") ? "failed" : `done · ${Math.round(performance.now() - start)} ms`);
    }
  }
}

function changed() {
  revision++;
  stop(live().checked ? "waiting…" : "paused");
  output.replaceChildren();
  output.classList.remove("blood-error");
  notice.textContent = "";
  if (embedded) expand.href = shareURL().href;
  if (live().checked) timer = window.setTimeout(run, 450);
}

function displayFile() {
  source.value = files[selected()][1];
  source.scrollTop = source.scrollLeft = 0;
  tabs.querySelector("#filename")!.scrollIntoView({ block: "nearest", inline: "nearest" });
  highlight();
  if (embedded) expand.href = shareURL().href;
}

function projectChanged(tab: number, options: { mode?: string; label?: string; live?: boolean } = {}) {
  const label = options.label ?? (example.value ? "" : example.selectedOptions[0].text);
  editor.send("project", {
    names: files.map(([name]) => name), tab, example: label ? "" : example.value,
    label, mode: options.mode ?? mode.value, live: options.live ?? live().checked
  });
  displayFile();
  changed();
}

function loadExample() {
  files = [[tabs.querySelector("#filename")!.textContent, exampleSource(example.value)]];
  displayFile();
  changed();
  if (live().checked) void run();
}

function review(project: FileSource[], label: string, selectedMode = detectMode(project[0]), index = 0) {
  files = project;
  projectChanged(files[index] ? index : 0, { label, mode: selectedMode, live: false });
  const origin = label === "Local file" ? "local file" : label === "GitHub" ? "GitHub import" : "shared source";
  output.textContent = `Review this ${origin}, then press run.`;
}

async function openProject(load: () => Promise<FileSource[]>, label: string) {
  if (live().checked) live().click();
  const current = ++revision;
  stop("opening…");
  try {
    const project = await load();
    if (current === revision) review(project, label);
  } catch (error) {
    if (current !== revision) return;
    progress("paused");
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

const fileDialog = document.querySelector<HTMLDialogElement>("#editor dialog")!;
fileDialog.onclick = event => {
  if ((event.target as Element).id !== "remove") return;
  const index = selected();
  if (!confirm("Delete " + files[index][0] + " from the project?")) return;
  files.splice(index, 1);
  fileDialog.close();
  projectChanged(0, { mode: index ? mode.value : detectMode(files[0]) });
};
fileDialog.onsubmit = event => {
  event.preventDefault();
  const form = event.target as HTMLFormElement;
  const action = form.dataset.action;
  const value = form.querySelector<HTMLInputElement>("#value")!.value.trim();
  if (action === "github") {
    fileDialog.close();
    void openProject(() => githubFiles(value), "GitHub");
    return;
  }
  const project = files.slice();
  const name = /\.blood$/i.test(value) ? value : value + ".blood";
  const index = action === "edit" ? selected() : files.length;
  project[index] = [name, files[index]?.[1] ?? ""];
  try { checkFiles(project, true); }
  catch (e) { form.querySelector("#form-error")!.textContent = (e as Error).message; return; }
  const entry = form.querySelector<HTMLInputElement>("#entry")?.checked;
  if (entry) project.unshift(...project.splice(index, 1));
  files = project;
  fileDialog.close();
  projectChanged(entry ? 0 : index, { mode: entry ? detectMode(files[0]) : mode.value });
  source.focus();
};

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

source.addEventListener("input", () => {
  files[selected()][1] = source.value;
  highlight();
  if (!selected() && mode.value === "run" && isWebApp(source.value)) change(mode, "web");
  else changed();
});
// Blood Web handles the controls at the island root before events reach document.
document.addEventListener("change", event => {
  if (event.target === example) loadExample();
  if (event.target === mode || (event.target as Element).id === "live") changed();
});
tabs.addEventListener("click", event => {
  if (source.readOnly && (event.target as Element).id === "filename") event.stopPropagation();
});
document.addEventListener("click", event => {
  if (tabs.contains(event.target as Node) && !fileDialog.open) displayFile();
});
editor.on<boolean>("run", running => {
  if (running) void run();
  else stop();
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
  if (example.value && exampleSource(example.value) === files[0][1] && files.length === 1 &&
      mode.value === detectMode([example.value + ".blood", files[0][1]])) {
    url.hash = "example=" + example.value;
  } else {
    const params = new URLSearchParams({ mode: mode.value });
    for (const [name, text] of files) {
      params.append("file", name);
      params.append("source", text);
    }
    if (selected()) params.set("tab", String(selected()));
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
  link.download = files[selected()][0];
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
    const id = params.get("example") || "hello";
    const shouldRun = !embedded || !query.has("paused");
    if (live().checked !== shouldRun) live().click();
    return change(example, exampleSource(id) ? id : "hello");
  }
  const requestedMode = params.get("mode");
  try {
    review(sharedFiles(params), "Shared code", requestedMode === "web" || requestedMode === "test" ? requestedMode : "run",
      Number(params.get("tab")));
  } catch (error) {
    stop();
    if (live().checked) live().click();
    notice.textContent = (error as Error).message;
  }
}

window.addEventListener("hashchange", openLink);
openLink();
