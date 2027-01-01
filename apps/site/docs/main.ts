import { pageIsland } from "../components/page.ts";
import "../components/search.ts";
import { progressText, showError, showTests } from "../../../packages/run-blood/src/display.js";
import type { BloodIsland, BloodPhase } from "run-blood";

void pageIsland("#navigation", "the table of contents").then(navigation => {
  const headings = Array.from(document.querySelectorAll("article h2, article h3"));
  let current = "";
  function activeSection() {
    let index = 0;
    while (headings[index + 1]?.getBoundingClientRect().top <= 130) index++;
    if (current === headings[index].id) return;
    current = headings[index].id;
    navigation.send("heading", current);
  }
  window.addEventListener("scroll", activeSection, { passive: true });
  activeSection();
});

// The MDX demo always uses the example directly above it.
for (const demo of document.querySelectorAll<HTMLElement>(".demo")) {
  const html = demo.previousElementSibling!.textContent;
  const tag = new DOMParser().parseFromString(html, "text/html").querySelector<HTMLScriptElement>('script[type="text/blood"]')!;
  const source = tag.text.trim();
  const mode = demo.dataset.mode!;
  const button = demo.querySelector("button")!;
  const output = demo.querySelector<HTMLElement>('[role="status"]')!;
  demo.querySelector("a")!.hash = tag.src ? "example=counter" : new URLSearchParams({ file: "main.blood", source, mode }).toString();
  let island: BloodIsland | undefined;
  button.onclick = async () => {
    if (island) {
      island.unmount();
      island = undefined;
      button.textContent = "Run";
      return;
    }
    button.disabled = true;
    output.classList.remove("blood-error");
    output.textContent = "Loading…";
    const options = {
      onProgress(phase: BloodPhase) {
        output.textContent = progressText(phase, mode === "web");
      }
    };
    try {
      const runtime = window.RunBlood;
      if (mode === "test") showTests(output, await runtime.test(source, options));
      else if (mode === "web") {
        island = await runtime.mount(output, new URL("../counter.blood", document.baseURI), options);
        button.textContent = "Stop";
      } else output.textContent = await runtime.run(source, options);
    } catch (error) { showError(output, error); }
    finally { button.disabled = false; }
  };
}

for (const block of document.querySelectorAll("article pre")) {
  const text = block.textContent;
  const bar = document.createElement("div");
  bar.className = "code-bar";
  bar.textContent = block.querySelector("code")!.className.replace("language-", "");
  const copy = document.createElement("button");
  copy.textContent = "Copy";
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = "Copied";
    } catch {
      window.getSelection()?.selectAllChildren(block);
      copy.textContent = "Selected";
    }
    setTimeout(() => { copy.textContent = "Copy"; }, 1800);
  };
  bar.append(copy);
  block.before(bar);
}
