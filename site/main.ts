const copy = document.querySelector("button")!;
const code = document.querySelector("code")!;
let reset: number;

copy.addEventListener("click", async () => {
  window.clearTimeout(reset);
  try {
    await navigator.clipboard.writeText(code.textContent);
    copy.textContent = "copied";
  } catch {
    const selection = window.getSelection();
    selection?.selectAllChildren(code);
    copy.textContent = "selected";
  }
  reset = window.setTimeout(() => { copy.textContent = "copy"; }, 2000);
});
