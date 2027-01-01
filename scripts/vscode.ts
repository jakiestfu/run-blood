import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { extractSource } from "../packages/run-blood/scripts/engine.ts";
import { scriptInjection } from "@run-blood/shiki";

const out = "dist/vscode";
const grammar = "editors/textmate/blood.tmLanguage.json";
await extractSource(".cache/site", [grammar, "editors/textmate/LICENSE"]);
const blood = JSON.parse(await readFile(".cache/site/" + grammar, "utf8"));
// A private scope lets this extension coexist with Blood's standalone grammar.
blood.scopeName = "source.blood.run-blood";
await mkdir(out, { recursive: true });
for (const file of ["package.json", "README.md"]) await copyFile("packages/vscode/" + file, out + "/" + file);
await copyFile("LICENSE", out + "/LICENSE");
await copyFile(".cache/site/editors/textmate/LICENSE", out + "/BLOOD-LICENSE.txt");
await writeFile(out + "/blood.tmLanguage.json", JSON.stringify(blood));
await writeFile(out + "/injection.tmLanguage.json", JSON.stringify(scriptInjection(blood.scopeName)));
