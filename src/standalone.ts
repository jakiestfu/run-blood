import compiler from "../dist/compiler.wasm.gz";
import { install } from "./inline.js";
import { createRunner } from "./runtime.js";

install(createRunner(() => new Response(compiler)));
