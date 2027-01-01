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

A custom TextMate rule ahead of the HTML rules recognized single-quoted,
double-quoted and unquoted type attributes. It gave `fn` the same
`storage.type.blood` scope as standalone Blood and kept a neighboring
JavaScript block in `source.js`. The rule missed multiline opening tags.

[parse5](https://parse5.js.org/interfaces/parse5.ParserOptions.html) 8.1.1
with `sourceCodeLocationInfo: true` found both inline programs in a second
test, including a multiline tag with a quoted `>` in another attribute.
It skipped the `data-type` lookalike and an external script when filtered
by exact attribute name and absence of `src`. Shiki highlighted both bodies.

## Where to integrate

- **Docs.** In [the MDX build](../scripts/docs.ts), use
  [Shiki's rehype integration](https://shiki.style/packages/rehype) for
  ordinary code fences. For HTML examples, parse the original snippet and
  highlight the ranges from `startTag.endOffset` to `endTag.startOffset`
  as Blood. Keep the rest as HTML. Preserve the exact code text, including
  newlines. The live demos and REPL links read it back through `textContent`.
  Leave external `src` tags alone. Highlight only the displayed copy, never
  insert spans into a runnable script.
- **REPL.** It already receives plain Blood. If the current small tokenizer
  falls short, try the same grammar in a lazy-loaded editor module. Measure
  download size, typing latency and scroll alignment before switching.
- **VS Code.** For people authoring HTML, try a
  [grammar injection](https://code.visualstudio.com/api/language-extensions/syntax-highlight-guide#injection-grammars)
  targeting `text.html.basic` and pulling in `source.blood` from
  [Blood's extension](https://github.com/anomalyco/blood/tree/dev/editors/textmate).
  Test multiline attributes and ordinary scripts in the editor. A browser
  loader cannot enable editor highlighting by itself.
- **Structural editing.** Blood also has a
  [Tree-sitter parser](https://github.com/anomalyco/tree-sitter-blood).
  Consider it if the editor needs incremental parsing or syntax-aware
  navigation.

This is a feasibility check. The site and published runtime do not depend on
Shiki or parse5 for highlighting.
