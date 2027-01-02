import type { BloodPhase, TestReport } from "./index.js";

export function progressText(phase: BloodPhase, web = false) {
  if (web && phase === "running") return "";
  return phase === "downloading" ? "Downloading compiler…" : phase[0].toUpperCase() + phase.slice(1) + "…";
}

export function showTests(target: HTMLElement, report: TestReport) {
  const { tests, passed, failed, skipped } = report;
  target.classList.toggle("blood-error", failed > 0);
  target.textContent = [
    ...tests.map(({ name, status, detail }) =>
      `${status.toUpperCase()}  ${name}${detail ? "\n  " + detail : ""}`),
    "",
    `${passed} passed, ${failed} failed, ${skipped} skipped`
  ].join("\n");
}

export function showError(target: HTMLElement, error: unknown) {
  target.classList.add("blood-error");
  const message = error instanceof Error ? error.message : String(error);
  const range = (error as { highlight?: { start: number; length: number } })?.highlight;
  if (!range?.length) {
    target.textContent = message;
    return;
  }
  const { start, length } = range;
  const mark = document.createElement("mark");
  mark.textContent = message.slice(start, start + length);
  target.replaceChildren(message.slice(0, start), mark, message.slice(start + length));
}
