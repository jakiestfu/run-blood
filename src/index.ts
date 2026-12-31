import { createRunner } from "./runtime.js";

/** Run one complete Blood program in an isolated browser worker. Rejects on diagnostics. */
export const run: (source: string) => Promise<string> = createRunner(() =>
  fetch(new URL("./compiler.wasm.gz", import.meta.url))
);
