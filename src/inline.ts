export function install(run: (source: string) => Promise<string>) {
  async function start() {
    for (const tag of document.querySelectorAll<HTMLScriptElement>('script[type="text/blood"]')) {
      const target = document.createElement("pre");
      target.className = "blood-output";
      target.setAttribute("aria-live", "polite");
      tag.after(target);
      target.textContent = "Running…";
      try {
        if (tag.hasAttribute("src")) throw Error("Use inline Blood source.");
        target.textContent = await run(tag.text);
      } catch (error) {
        target.classList.add("blood-error");
        target.textContent = error instanceof Error ? error.message : String(error);
      }
    }
  }
  window.BloodInline = Object.freeze({ run });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
