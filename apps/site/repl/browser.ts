import { connectCode } from "../components/code.ts";

// Pointer capture, scroll offsets and Shiki operate on native editor elements.
export function connectEditor(source: HTMLTextAreaElement, layout: string | null) {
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

  return connectCode(source);
}
