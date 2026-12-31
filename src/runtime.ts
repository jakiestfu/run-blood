import type { Evaluation, Result } from "./protocol.js";
import rt from "../vendor/rt.blood";
import std from "../vendor/std.blood";
import stdio from "../vendor/stdio.blood";
import text from "../vendor/text.blood";

// esbuild injects the compiled worker so a page can load from any origin.
declare const WORKER_SOURCE: string;
type LoadCompiler = () => Response | Promise<Response>;

// The evaluator reads these files in order after the program, separated by NUL.
const library = [rt, std, stdio, text];

async function compile(load: LoadCompiler): Promise<WebAssembly.Module> {
  const response = await load();
  if (!response.ok) throw Error(`Could not load Blood compiler (HTTP ${response.status}).`);

  // Some servers send Content-Encoding: gzip, so fetch may have decoded it already.
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return WebAssembly.compile(bytes);
  const wasm = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return WebAssembly.compileStreaming(new Response(wasm, {
    headers: { "Content-Type": "application/wasm" }
  }));
}

async function evaluate(input: Evaluation): Promise<string> {
  const script = new Blob([WORKER_SOURCE], { type: "text/javascript" });
  const url = URL.createObjectURL(script);
  let worker: Worker | undefined;
  let timer: number | undefined;
  try {
    const instance = new Worker(url);
    worker = instance;
    return await new Promise<string>((resolve, reject) => {
      timer = window.setTimeout(() => reject(Error("Blood timed out after 12 seconds.")), 12000);
      instance.onerror = event => reject(Error(event.message || "Worker failed to start."));
      instance.onmessage = ({ data }: MessageEvent<Result>) => {
        if ("error" in data) reject(Error(data.error));
        else resolve(data.value);
      };
      instance.postMessage(input);
    });
  } finally {
    window.clearTimeout(timer);
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}

export function createRunner(load: LoadCompiler) {
  let compiled: Promise<WebAssembly.Module> | undefined;
  return async function run(source: string): Promise<string> {
    if (typeof source !== "string" || source.length > 65536 || !source.trim() || source.includes("\0") ||
        new TextEncoder().encode(source).length > 65536) {
      throw Error("Expected one nonempty Blood program of at most 64 KiB without NUL bytes.");
    }
    const module = await (compiled ??= compile(load).catch(error => {
      compiled = undefined;
      throw error;
    }));
    return evaluate({ module, source, library });
  };
}
