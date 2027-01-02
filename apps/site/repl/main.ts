import { pageIsland } from "../components/page.ts";
import "../components/search.ts";
import { isWebApp } from "../../../packages/run-blood/src/entry.js";
import { checkFiles, chooseEntry, detectMode, githubFiles, sharedFiles, type FileSource } from "./project.ts";
import score from "../../../examples/web/score.blood?raw";
import scoreProgram from "../../../examples/web/score.blood";

declare const COUNTER_SOURCE: string;
const sources = import.meta.glob<string>("./examples/*.blood", { query: "?raw", import: "default", eager: true });
const commands = import.meta.glob<URL>(["./examples/*.blood", "!./examples/tests.blood", "!./examples/error.blood"],
  { import: "default", eager: true });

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
await customElements.whenDefined("blood-repl");
const repl = document.querySelector("blood-repl")!;
repl.examples = {
  hello: { label: "Hello Blood", source: exampleSource("hello") },
  counter: { label: "Web counter", source: COUNTER_SOURCE, filename: "counter.blood" },
  score: { label: "Web score", source: score, filename: "score.blood" },
  dice: { label: "Dice & JSON", source: exampleSource("dice") },
  collections: { label: "JSON & collections", source: exampleSource("collections") },
  strings: { label: "Strings", source: exampleSource("strings") },
  calendar: { label: "Leap years", source: exampleSource("calendar") },
  tests: { label: "Unit tests", source: exampleSource("tests"), mode: "test" },
  error: { label: "Type error", source: exampleSource("error") }
};
document.querySelector("#examples")!.append(repl.examplePicker);
const mode = document.querySelector<HTMLSelectElement>("#mode")!;
const live = () => document.querySelector<HTMLInputElement>("#live")!;
const notice = document.querySelector("#notice")!;
const expand = document.querySelector<HTMLAnchorElement>("#expand")!;
const query = new URLSearchParams(location.search);
const embedded = query.has("embed");
const layout = embedded ? query.get("layout") : null;
repl.toggleAttribute("readonly", embedded && query.has("readonly"));
document.body.classList.toggle("readonly", repl.hasAttribute("readonly"));
document.body.classList.toggle("embedded", embedded);

let files: FileSource[] = [["main.blood", ""]];
function selected() { return files.findIndex(([name]) => name === repl.activeFile); }
const picker = document.querySelector<HTMLInputElement>("#file")!;
let timer: number;
let revision = 0;
let running = false;
repl.addEventListener("blood:status", () => {
  if (running === repl.running) return;
  running = repl.running;
  editor.send("running", running);
});
repl.addEventListener("blood:tab", () => {
  editor.send("tab", selected());
  if (embedded) expand.href = shareURL().href;
});

function stop(status = "stopped") {
  clearTimeout(timer);
  repl.stop(status);
}

function originalExample() {
  const id = repl.example;
  return id && files.length === 1 && exampleSource(id) === files[0][1] &&
    mode.value === detectMode([id + ".blood", files[0][1]]) ? id : "";
}

function run() {
  clearTimeout(timer);
  const id = originalExample();
  const wasm = id === "score" ? scoreProgram : id === "counter" ? new URL("../counter.wasm", document.baseURI)
    : commands["./examples/" + id + ".blood"];
  return repl.run({}, wasm).catch(() => {}); // The component displays diagnostics.
}

function changed() {
  revision++;
  repl.mode = mode.value as typeof repl.mode;
  stop(live().checked ? "waiting…" : "paused");
  notice.textContent = "";
  if (embedded) expand.href = shareURL().href;
  if (live().checked) timer = window.setTimeout(run, 450);
}

function projectChanged(tab: number, options: { mode?: string; live?: boolean } = {}) {
  editor.send("project", {
    names: files.map(([name]) => name), tab, mode: options.mode ?? mode.value, live: options.live ?? live().checked
  });
  repl.files = Object.fromEntries(files);
  repl.activeFile = files[tab][0];
  changed();
}

repl.addEventListener("blood:example", () => {
  files = Object.entries(repl.files);
  editor.send("project", { names: Object.keys(repl.files), tab: 0, mode: repl.mode, live: live().checked });
  changed();
  if (live().checked) void run();
});

function review(project: FileSource[], label: string, selectedMode = detectMode(project[0]), index = 0) {
  files = project;
  projectChanged(files[index] ? index : 0, { mode: selectedMode, live: false });
  const origin = label === "Local file" ? "local file" : label === "GitHub" ? "GitHub import" : "shared source";
  repl.stop("paused", `Review this ${origin}, then press Run.`);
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
    stop("paused");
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
  repl.focus();
};

document.querySelector("#open")!.addEventListener("click", () => picker.click());
picker.addEventListener("change", () => {
  if (picker.files) localFiles(picker.files);
  picker.value = "";
});
repl.addEventListener("dragover", event => {
  if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
});
repl.addEventListener("drop", event => {
  if (repl.hasAttribute("readonly") || !event.dataTransfer?.files.length) return;
  event.preventDefault();
  localFiles(event.dataTransfer.files);
});

repl.addEventListener("blood:edit", () => {
  files[selected()][1] = repl.files[repl.activeFile];
  if (!selected() && mode.value === "run" && isWebApp(repl.source)) change(mode, "web");
  else changed();
});
// Blood Web handles the controls at the island root before events reach document.
document.addEventListener("change", event => {
  if (event.target === mode || (event.target as Element).id === "live") changed();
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
  } else if (event.key === "Escape" && repl.running) stop();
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
  if (originalExample()) {
    url.hash = "example=" + repl.example;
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
    ? "Readers see your source and press Run to start. Anyone with the embed can read the code."
    : "The component runs on your page. The hosted iframe runs separately and can load the precompiled example.";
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
  if ((event.submitter as HTMLButtonElement)?.value === "component") {
    const tag = document.createElement("blood-repl");
    tag.style.height = height + "px";
    tag.mode = repl.mode;
    tag.setAttribute("layout", embedLayout.value);
    tag.toggleAttribute("readonly", readOnly.checked && !readOnly.disabled);
    tag.toggleAttribute("autorun", !paused.checked);
    tag.setAttribute("files", JSON.stringify(repl.files));
    const loader = '<script type="module" src="https://unpkg.com/run-blood@latest/dist/repl.js"></script>';
    embedDialog.close();
    void copy(loader + "\n" + tag.outerHTML, "Embed copied. Paste the component into your page.");
    return;
  }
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
  link.href = URL.createObjectURL(new Blob([repl.files[repl.activeFile]], { type: "text/plain;charset=utf-8" }));
  link.download = files[selected()][0];
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

function openLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  const custom = params.has("source") || params.has("github");
  // Shared programs must remain visible for review before execution.
  document.body.classList.toggle("output-only", layout === "output" && !custom);
  repl.setAttribute("layout", layout === "output" && custom ? "auto" : layout ?? "auto");
  if (!params.has("source") && params.has("github")) {
    void openProject(() => githubFiles(params.get("github")!), "GitHub");
    return;
  }
  if (!params.has("source")) {
    const id = params.get("example") || "hello";
    const shouldRun = !embedded || !query.has("paused");
    if (live().checked !== shouldRun) live().click();
    repl.example = Object.hasOwn(repl.examples, id) ? id : "hello";
    return;
  }
  const requestedMode = params.get("mode");
  try {
    review(sharedFiles(params), "Shared code", requestedMode === "web" || requestedMode === "test" || requestedMode === "run" ? requestedMode : undefined,
      Number(params.get("tab")));
  } catch (error) {
    stop();
    if (live().checked) live().click();
    notice.textContent = (error as Error).message;
  }
}

window.addEventListener("hashchange", openLink);
openLink();
