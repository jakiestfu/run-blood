import "./page.css";
import type { BloodIsland } from "run-blood";

// Each page has a single eager app. Retry just its tag so page state survives.
export async function pageIsland(selector: string, label: string): Promise<BloodIsland> {
  const runtime = window.RunBlood;
  let tag = document.querySelector<HTMLScriptElement>('script[data-mount="' + selector + '"]')!;
  await runtime?.ready();
  for (;;) {
    try {
      return await runtime.whenMounted(selector);
    } catch (error) {
      console.warn("Could not load " + label, error);
      const status = document.createElement("div");
      status.className = "load-error";
      status.setAttribute("role", "alert");
      const retry = document.createElement("button");
      retry.textContent = "Retry";
      status.append("Couldn’t load " + label + ". ", retry);
      if (tag.nextElementSibling?.matches(".blood-output.blood-error")) tag.nextElementSibling.remove();
      tag.after(status);
      await new Promise<void>(resolve => {
        retry.onclick = () => runtime ? resolve() : location.reload();
      });
      status.textContent = "Loading " + label + "…";
      const next = tag.cloneNode(true) as HTMLScriptElement;
      tag.replaceWith(next);
      tag = next;
      await runtime.scan(tag);
      status.remove();
    }
  }
}
