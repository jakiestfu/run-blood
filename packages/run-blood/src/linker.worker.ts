import { link } from "./link.js";

self.onmessage = async ({ data }) => {
  try { postMessage({ value: await link(data) }); }
  catch (error) { postMessage({ error: (error as Error).message }); }
};
