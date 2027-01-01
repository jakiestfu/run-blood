import clang from "../dist/clang.gz";
import compiler from "../dist/compiler.wasm.gz";
import { install } from "./inline.js";
import { createRunner } from "./runtime.js";

const base = (document.currentScript as HTMLScriptElement | null)?.src || document.baseURI;
install(createRunner(
  () => new Response(compiler),
  () => new Response(clang),
  () => import(new URL("./blood-web.js", base).href),
  () => import(new URL("./highlight.js", base).href)
));
