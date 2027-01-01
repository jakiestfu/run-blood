# Highlighting Blood in HTML

The [MDX guide](https://jakiestfu.github.io/run-blood/docs/) highlights
`blood` code fences and Blood inside HTML examples with
[`@run-blood/shiki`](../packages/shiki/). This private workspace package
uses [Shiki's custom language support](https://shiki.style/guide/load-lang).
The guide serves static HTML. The REPL loads Shiki in a separate worker.
The hosted runtime and builds from `main` expose `highlight(source, language)`.
It loads `highlight.js` on demand with the same language registrations,
Shiki's JavaScript regex engine and the GitHub Dark theme. Pass `"blood"`
(the default) or `"html"`. The compiler and Blood Web stay unloaded.
All dependencies are bundled at build time.

## How the adapter works

1. [The site build](../scripts/site.ts) extracts the
   [TextMate grammar](https://github.com/anomalyco/blood/blob/e81cbcb1b714fe58b5f7105029795fb684385674/editors/textmate/blood.tmLanguage.json)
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

The [REPL worker](../site/repl/highlight.ts) uses Shiki's JavaScript regex
engine and the pinned grammar to color plain Blood without loading another
Wasm module. The textarea stays editable while highlighting is in flight.
The editor ignores stale results and renders tokens as text.

[Run Blood for HTML](../packages/vscode/) uses the same
[grammar injection](https://code.visualstudio.com/api/language-extensions/syntax-highlight-guide#injection-grammars)
as the guide. The [packager](../scripts/vscode.ts) assigns Blood a private
scope so the extension can coexist with Blood's standalone file support.
It includes the upstream license and needs no activation code.

Run `pnpm build:vscode` to produce a VSIX. Test it with a multiline script
tag followed by ordinary HTML and JavaScript. In VS Code's **Developer:
Inspect Editor Tokens and Scopes** command, check for `storage.type.blood`
on `fn` and normal HTML scopes after the closing tag.
