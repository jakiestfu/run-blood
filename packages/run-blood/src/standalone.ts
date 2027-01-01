import clang from "../dist/clang.gz";
import compiler from "../dist/compiler.wasm.gz";
import { install } from "./inline.js";
import { createRunner } from "./runtime.js";
import { toolchain } from "./compiler.js";

const base = (document.currentScript as HTMLScriptElement | null)?.src || document.baseURI;
install(createRunner(
  toolchain(() => new Response(compiler), () => new Response(clang), { embedded: true }),
  () => import(new URL("./blood-web.js", base).href),
  () => import(new URL("./highlight.js", base).href)
));
