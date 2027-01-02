import "blood-web/gpu";
import ink from "./ink.blood";

const root = document.querySelector<HTMLElement>("#ink")!;
const logo = document.querySelector("h1 img, header img")!;
const app = await window.RunBlood.mount(root, ink);
const canvas = root.querySelector("canvas")!;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let until = 0, frame = 0;

function paint(now: number, x: number, y: number, press: boolean) {
  app.send("frame", { time: now / 1000, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, press, x, y });
}

// Stop drawing when the last pulse in Blood's shader has faded.
function tick(now: number) {
  const rect = logo.getBoundingClientRect();
  paint(now, rect.left + rect.height / 3, rect.top + rect.height / 2, false);
  frame = 0;
  if (now < until && !reduced.matches && canvas.dataset.bwGpu !== "none") frame = requestAnimationFrame(tick);
  else root.classList.remove("active");
}

export function splash(x: number, y: number) {
  if (reduced.matches) return;
  const now = performance.now();
  until = now + 2500;
  root.classList.add("active");
  paint(now, x, y, true);
  if (!frame) frame = requestAnimationFrame(tick);
}
