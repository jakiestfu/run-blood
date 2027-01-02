# @run-blood/shiki

Private workspace adapter for [Shiki](https://shiki.style/guide/load-lang).
It registers Blood's TextMate grammar as `blood` and extends Shiki's HTML
grammar to recognize `<script type="text/blood">`. It leaves Shiki's
default HTML registration unchanged for other users.

The [MDX build](../../apps/site/docs/guide.ts) passes in the grammar from the pinned
Blood source archive. After `pnpm build:site`, try this from the workspace
root with Node 24 in module mode.

```js
import { readFile } from "node:fs/promises";
import { createHighlighter } from "shiki";
import { bloodLanguages } from "@run-blood/shiki";

const path = ".cache/site/editors/textmate/blood.tmLanguage.json";
const grammar = JSON.parse(await readFile(path, "utf8"));
const highlighter = await createHighlighter({
  themes: ["github-dark"],
  langs: bloodLanguages(grammar)
});

const source = '<script type="text/blood">pub fn main() -> i64 { 42 }</script>';
console.log(highlighter.codeToHtml(source, { lang: "html", theme: "github-dark" }));
highlighter.dispose();
```

Use `lang: "blood"` for a standalone file. Register the returned languages
together in a fresh highlighter so the extended HTML grammar loads first.

This package ships no browser runtime, editor extension or vendored grammar.
See [highlighting notes](../../docs/highlighting.md) for the scope rules and tests.
