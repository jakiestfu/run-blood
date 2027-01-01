/// <reference types="run-blood/client" />
import "run-blood/auto";
import { runWasm } from "run-blood";
import answer from "./answer.blood";

document.querySelector("#answer")!.textContent = await runWasm(answer);
