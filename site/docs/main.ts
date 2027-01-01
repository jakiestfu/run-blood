import { progressText, showError, showTests } from "../../packages/run-blood/src/display.js";
import type { BloodIsland, BloodPhase } from "../../packages/run-blood/src/index.js";

const menu = document.querySelector<HTMLButtonElement>("aside button")!;
menu.onclick = () => menu.setAttribute("aria-expanded", String(menu.getAttribute("aria-expanded") !== "true"));
const links = document.querySelectorAll<HTMLAnchorElement>("aside a");
for (const link of links) link.onclick = () => menu.setAttribute("aria-expanded", "false");
const headings = Array.from(links, link => document.getElementById(link.hash.slice(1))!);
function activeSection() {
  let index = 0;
  while (headings[index + 1]?.getBoundingClientRect().top <= 130) index++;
  links.forEach((link, i) => link.classList.toggle("active", i === index));
}
window.addEventListener("scroll", activeSection, { passive: true });
activeSection();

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
        const response = await fetch("../counter.blood");
        if (!response.ok) throw Error("Could not load counter.blood");
        island = await runtime.mount(output, await response.text(), options);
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
