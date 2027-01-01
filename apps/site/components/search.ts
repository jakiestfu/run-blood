import "./search.css";
import search from "./search.blood";

declare const SECTIONS: { id: string; title: string; keywords: string }[];

const trigger = document.querySelector<HTMLButtonElement>("#find-docs")!;
const dialog = document.createElement("dialog");
dialog.id = "docs-search";
dialog.setAttribute("aria-label", "Search docs");
dialog.innerHTML = '<form method="dialog"><strong>Search docs</strong><button>Close</button></form><div></div>';
document.body.append(dialog);
const root = dialog.querySelector("div")!;
const docs = new URL("./docs/", document.querySelector<HTMLScriptElement>('script[src$="/auto.js"]')!.src);
const newTab = trigger.hasAttribute("data-new-tab");
const sections = SECTIONS.map(({ id, title, keywords }) => ({
  title, keywords, href: docs.href + "#" + id
}));

trigger.hidden = false;
trigger.onclick = () => dialog.showModal();

async function prepare() {
  const controller = new AbortController();
  const { signal } = controller;
  dialog.addEventListener("close", () => {
    controller.abort();
    void prepare();
  }, { once: true });
  root.textContent = "Loading search…";
  try {
    await window.RunBlood.mount(root, search, {
      signal, load: "visible", props: { sections, new_tab: newTab }
    });
    root.querySelector("input")?.focus();
  } catch {
    if (signal.aborted) return;
    const link = document.createElement("a");
    link.href = docs.href;
    if (newTab) link.target = "_blank";
    link.textContent = "Open the docs";
    root.replaceChildren("Search unavailable. ", link);
  }
}
void prepare();

dialog.onclick = event => {
  if (event.target instanceof HTMLAnchorElement) dialog.close();
};
dialog.onkeydown = event => {
  if (event.isComposing || !(event.target instanceof HTMLInputElement)) return;
  if (event.key === "Enter") root.querySelector("a")?.click();
  if (event.key === "Escape") {
    event.preventDefault();
    dialog.close();
  }
};
