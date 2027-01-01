import { wasi } from "./wasi.js";

self.onmessage = async ({ data }) => {
  try {
    const result = await wasi(data, data.incremental ? reply => new Promise(resolve => {
      self.onmessage = ({ data }) => resolve(data.source);
      postMessage(reply);
    }) : undefined);
    postMessage(result);
  } catch (error) {
    const details = error instanceof Error && "exitCode" in error ? { ...error } : undefined;
    postMessage({ error: error instanceof Error ? error.message : String(error), details });
  }
};
