# Highlighting Blood in HTML

**Recommendation** — use [Shiki](https://shiki.style/guide/load-lang) at
build time for the MDX guide. Reuse the
[TextMate grammar shipped with Blood](https://github.com/anomalyco/blood/blob/c3b7430d145ebedb7248e0b92a86780d14c8c211/editors/textmate/blood.tmLanguage.json)
from the archive the site already downloads. This keeps the syntax rules in
sync with the evaluator without adding a highlighter to the runtime.

## What worked in a temporary project

With Shiki 4.8.3, registering the grammar as `blood` and keeping its
`source.blood` scope highlighted a standalone program. The built-in HTML
grammar still classified the body of `<script type="text/blood">` as
`source.unknown`. A language alias alone does not teach HTML how to
switch grammars inside a script.

A first attempt matched the entire opening tag. That missed multiline
tags. **Injecting at the type attribute worked in both Shiki 4.8.3 and
vscode-textmate 9.4.1** with [VS Code's HTML grammar](https://github.com/microsoft/vscode/blob/main/extensions/html/syntaxes/html.tmLanguage.json).
The HTML grammar already tracks whether it is parsing a script. Let it
handle the attributes up to the point where it chooses a language.

- Single quotes, double quotes, unquoted values and multiline opening tags
  worked. The `fn` token received `storage.type.blood` in each case.
- `data-type`, `type="module"` and `type="text/plain"` stayed out of Blood.
  The next HTML element and JavaScript block kept their original scopes.
- Reassembling the Shiki tokens reproduced all six HTML examples in the
  MDX guide exactly. Both examples with `pub fn` got Blood function tokens.

### Tested injection

This prototype depends on the HTML grammar's scope names. Excluding
`meta.tag.metadata.script.start.html` is important. Without it, the first
version leaked JavaScript highlighting into the HTML after the closing tag.

```ts
const injection = {
  scopeName: "blood.injection",
  injectionSelector: "L:text.html.basic meta.embedded.block.html - meta.tag.metadata.script.start.html - source - string - comment - meta.embedded.block.blood",
  patterns: [{
    begin: String.raw`(?i)(?<!\S)(type)\s*=\s*("text/blood"|'text/blood'|text/blood(?=[\s>]))`,
    beginCaptures: {
      1: { name: "entity.other.attribute-name.html" },
      2: { name: "string.quoted.html" }
    },
    end: String.raw`(<)(?=/(?i:script))`,
    endCaptures: { 1: { name: "punctuation.definition.tag.begin.html" } },
    patterns: [
      { begin: ">", end: "(?=</(?i:script))", contentName: "meta.embedded.block.blood",
        patterns: [{ include: "source.blood" }] },
      { include: "text.html.basic#attribute" }
    ]
  }]
}
```

For Shiki, register the upstream grammar with `name: "blood"`. Clone the
`html` registration from `shiki/langs/html.mjs`, append `blood` to
`embeddedLangs` and add `{ patterns: injection.patterns }` to its
`injections` under the key `injection.injectionSelector`. Keep existing
injections and register JavaScript and CSS too. Test again when updating
the grammar. This experiment used a tokenizer, not a packaged extension.

### Parser alternative

[parse5](https://parse5.js.org/interfaces/parse5.ParserOptions.html) 8.1.1
with `sourceCodeLocationInfo: true` found both inline programs in a second
test, including a multiline tag with a quoted `>` in another attribute.
It skipped the `data-type` lookalike and an external script when filtered
by exact attribute name and absence of `src`. Shiki highlighted both bodies.

## Where to integrate

- **Docs.** In [the MDX build](../scripts/docs.ts), use
  [Shiki's rehype integration](https://shiki.style/packages/rehype) with
  the extended HTML grammar. Preserve the exact code text, including
  newlines. The live demos and REPL links read it back through `textContent`.
  Leave external `src` tags alone. Highlight only the displayed copy, never
  insert spans into a runnable script.
- **REPL.** It already receives plain Blood. If the current small tokenizer
  falls short, try the same grammar in a lazy-loaded editor module. Measure
  download size, typing latency and scroll alignment before switching.
- **VS Code.** For people authoring HTML, contribute this
  [grammar injection](https://code.visualstudio.com/api/language-extensions/syntax-highlight-guide#injection-grammars)
  targeting `text.html.basic` and pulling in `source.blood` from
  [Blood's extension](https://github.com/anomalyco/blood/tree/dev/editors/textmate).
  Map `meta.embedded.block.blood` to the `blood` language ID using
  `embeddedLanguages`. Test it in an actual editor. A browser
  loader cannot enable editor highlighting by itself.
- **Structural editing.** Blood also has a
  [Tree-sitter parser](https://github.com/anomalyco/tree-sitter-blood).
  Consider it if the editor needs incremental parsing or syntax-aware
  navigation.

This is a feasibility check. The site and published runtime do not depend on
Shiki or parse5 for highlighting.
