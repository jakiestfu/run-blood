# Highlighting Blood in HTML

The [MDX guide](https://jakiestfu.github.io/run-blood/docs/) highlights
`blood` code fences and Blood inside HTML examples with
[`@run-blood/shiki`](../packages/shiki/). This private workspace package
uses [Shiki's custom language support](https://shiki.style/guide/load-lang).
The browser receives static HTML. The runtime and REPL have no Shiki dependency.

## How the adapter works

1. [The site build](../scripts/site.ts) extracts the
   [TextMate grammar](https://github.com/anomalyco/blood/blob/c3b7430d145ebedb7248e0b92a86780d14c8c211/editors/textmate/blood.tmLanguage.json)
   from the verified Blood archive used by the evaluator.
2. [The adapter](../packages/shiki/src/index.ts) registers that grammar as
   `blood` with scope `source.blood`. It extends a copy of Shiki's HTML
   grammar and retains its JavaScript, CSS and existing injection rules.
3. [The guide renderer](../scripts/docs.ts) renders the tokens as escaped
   text in colored spans. Only the displayed example receives markup.
   Copy, Run and Open in REPL read the original source through `textContent`.

Registering Blood alone leaves the body of a `text/blood` script in
`source.unknown`. Matching the entire opening tag misses multiline
attributes. The adapter lets HTML parse the tag and injects at the
`type` attribute when the grammar chooses an embedded language. Excluding
`meta.tag.metadata.script.start.html` lets the opening-tag rule finish
so JavaScript highlighting cannot leak into the following HTML.

## Checking changes

Run `pnpm test` after changing the grammar, Shiki version or rendering.

- [Scope tests](../test/highlighting.test.ts) check quoted, unquoted and
  multiline attributes, neighboring JavaScript, ordinary HTML and a
  `data-type` lookalike.
- [Browser tests](../test/browser.test.ts) compare the text of every
  rendered block with the original MDX, check highlighting in both kinds
  of examples and exercise the interactive demos.

If a future HTML grammar changes how script scopes work, a fallback is
[parse5 with source locations](https://parse5.js.org/interfaces/parse5.ParserOptions.html).
In a separate experiment, the parser identified the exact inline source
ranges even with a quoted `>` in another attribute. It isn't needed for
the current build.

## Editor support

The REPL has its own small tokenizer. It receives plain Blood, so it
doesn't need the HTML injection. Measure download size, typing latency
and scroll alignment before changing it.

The same injection worked in a separate test with `vscode-textmate` 9.4.1
and [VS Code's HTML grammar](https://github.com/microsoft/vscode/blob/main/extensions/html/syntaxes/html.tmLanguage.json).
For an editor extension, contribute a [grammar injection](https://code.visualstudio.com/api/language-extensions/syntax-highlight-guide#injection-grammars)
to `text.html.basic`, use `source.blood` from
[Blood's extension](https://github.com/anomalyco/blood/tree/dev/editors/textmate)
and map `meta.embedded.block.blood` to the `blood` language ID using
`embeddedLanguages`. There is no packaged editor extension in this repository.
