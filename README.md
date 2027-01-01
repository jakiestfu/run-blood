<div align="center">

<a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/run-blood.svg" alt="Run Blood" width="360"></a>

**The easiest way to run Blood in the browser.**

[![npm version](https://img.shields.io/npm/v/run-blood?style=flat-square&color=dc1f3a)](https://www.npmjs.com/package/run-blood)
[![Blood 0.0.29](https://img.shields.io/badge/Blood-v0.0.29-dc1f3a?style=flat-square)](https://github.com/anomalyco/blood/releases/tag/v0.0.29)
[![Blood Web 6584f92c](https://img.shields.io/badge/Blood_Web-6584f92c-dc1f3a?style=flat-square)](https://github.com/anomalyco/blood-web/commit/6584f92cfdea503d8c436a8d6c6c21040738aab4)
[![MIT license](https://img.shields.io/github/license/jakiestfu/run-blood?style=flat-square&color=dc1f3a)](https://github.com/jakiestfu/run-blood/blob/main/LICENSE)
[![Build status](https://img.shields.io/github/actions/workflow/status/jakiestfu/run-blood/pages.yml?branch=main&style=flat-square&label=build)](https://github.com/jakiestfu/run-blood/actions/workflows/pages.yml)

[Website](https://jakiestfu.github.io/run-blood/) · [Open the REPL](https://jakiestfu.github.io/run-blood/repl/) · [Docs](https://jakiestfu.github.io/run-blood/docs/) · [npm](https://www.npmjs.com/package/run-blood) · [Examples](examples/) · [Feature matrix](#feature-matrix) · [FAQ](#faq)

</div>

Run Blood is an unofficial browser runtime and loader. [Blood](https://github.com/anomalyco/blood)
provides the language, compiler and evaluator. [Blood Web](https://github.com/anomalyco/blood-web)
provides the UI framework and DOM renderer. Run Blood connects both to HTML.

Put a program in a `<script type="text/blood">` tag or point `src` at a
`.blood` file. The browser runs the code locally. Readers can try a tutorial,
share a failing test or change a working UI without installing a toolchain.

<p align="center">
  <a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/hero.jpg" width="640" alt="The Run Blood homepage with an inline program that prints Hello from Blood!"></a>
</p>

## Try it

[Edit a program](https://jakiestfu.github.io/run-blood/repl/#example=hello) · [Run unit tests](https://jakiestfu.github.io/run-blood/repl/#example=tests) · [Change a Blood Web counter](https://jakiestfu.github.io/run-blood/repl/#example=counter)

Paste this into an HTML page to display **42**.

```html
<script type="module" src="https://jakiestfu.github.io/run-blood/auto.js"></script>
<script type="text/blood">
  namespace math
  pub fn main() -> i64 { 6 * 7 }
</script>
```

To put a compiled Blood Web component on a page, use the [versioned loader](https://jakiestfu.github.io/run-blood/docs/#blood-app).

```html
<script type="module" src="https://jakiestfu.github.io/run-blood/v0.2.0/auto.js"></script>
<blood-app src="https://jakiestfu.github.io/run-blood/counter.wasm" start="10"></blood-app>
```

| Entry point | What you get |
| --- | --- |
| [Hosted loader](https://jakiestfu.github.io/run-blood/docs/#quick-start) | Follows `main`. Uses Blood 0.0.29 and [Blood Web `6584f92c`](https://github.com/anomalyco/blood-web/tree/6584f92cfdea503d8c436a8d6c6c21040738aab4). |
| [npm](https://www.npmjs.com/package/run-blood) | `npm install run-blood` for bundlers. Version 0.2.0 still uses Blood 0.0.28. |
| [Self-hosted build](https://jakiestfu.github.io/run-blood/docs/#build-for-a-public-site) | Serve the module loader and its assets, or use the standalone script with the compiler included. |

## Packages

| Workspace package | Purpose |
| --- | --- |
| [`run-blood`](packages/run-blood/) | Browser runtime and TypeScript API. Use named imports or `run-blood/auto` for script tags and `<blood-app>`. |
| [`@run-blood/shiki`](packages/shiki/) | Private build tool for highlighting Blood files and `text/blood` blocks inside HTML in the [MDX guide](site/docs/guide.mdx) and the optional browser highlighter. |
| [Run Blood for HTML](packages/vscode/) | [Download the VSIX](https://github.com/jakiestfu/run-blood/releases/download/v0.2.0/run-blood-html-0.2.0.vsix) for syntax highlighting in VS Code. |

## Feature matrix

This tracks the hosted build. Unchecked items are gaps in browser support.

[Upstream compatibility runs](https://github.com/jakiestfu/run-blood/actions/workflows/compat.yml)
test the [pinned versions](packages/run-blood/upstream.json) against new
Blood releases and Blood Web revisions. Blood Web declares the compiler
it needs in `workspace.blood`. The two projects are versioned independently.

### What Run Blood adds

- [x] Inline programs, external files and shared libraries
- [x] On-demand compiler loading and automatic Blood Web detection
- [x] TypeScript API, cancellation, output targets and DOM events
- [x] Check source without running it and collect diagnostics across files
- [x] Preload the compiler, run a URL and manage editable projects from JavaScript
- [x] Scan dynamically inserted scripts and read JSON results in JavaScript
- [x] Configure playground layout, editor access, height and startup behavior
- [x] Highlight Blood and HTML on demand with Shiki
- [x] Connect an external formatter
- [ ] Built-in formatting from Blood
- [x] [Full-screen REPL, editable embeds and shareable URLs](https://jakiestfu.github.io/run-blood/docs/#repl-and-embeds)
- [x] Local files, diagnostic jumps, HTML export and source downloads
- [x] [Syntax highlighting](docs/highlighting.md) for standalone Blood and inline HTML examples in the guide
- [x] Multi-file editing, project links and diagnostic jumps across files
- [x] [Import a public GitHub file](https://jakiestfu.github.io/run-blood/repl/#github=https://github.com/jakiestfu/run-blood/blob/main/examples/web/score.blood) or a Gist for review
- [x] Blood's TextMate grammar in the REPL and a VS Code extension for `text/blood`

### Running Blood source

- [x] Type checking, evaluation and captured console output in a worker
- [x] [Multiple source files](https://jakiestfu.github.io/run-blood/docs/#load-blood-files) through script tags or the JavaScript API
- [x] Unit tests and parameterized tests through Blood's VM runner
- [x] [Selected standard library functions](https://jakiestfu.github.io/run-blood/docs/#browser-standard-library) for text, vectors, integers, dates and JSON encoding
- [x] [100 standard library examples](docs/stdlib.md) match native Blood in the evaluator and browser WASI
- [x] `text.find` and `Vec.sort` in interpreted source
- [x] [Use `Map`, `Set` and `std.json.decode` in the REPL](https://jakiestfu.github.io/run-blood/repl/#example=collections)
- [ ] Complete upstream standard library
- [ ] Native package resolution
- [ ] Property tests
- [ ] Native compilation
- [ ] Verification workflows

### Precompiled Blood

- [x] Run a trusted [WASI command](https://jakiestfu.github.io/run-blood/docs/#run-a-precompiled-command) with text input and output
- [x] Exchange JSON with compiled commands using `runWasmJSON`
- [x] Use Blood's JSON decoder, maps and sets in [compiled code](examples/wasm/)
- [ ] General-purpose WASI environment

### Running Blood Web

- [x] Mount and unmount trusted, precompiled v4 Wasm islands
- [x] Mount `<blood-app>` on insertion, remount on prop changes and clean up on removal
- [x] Pass HTML attributes or JSON to compiled islands that export `rb_props`
- [x] Pass encoded props and preload Blood Web's network, host and motion features
- [x] Preview editable `web.App.from` components with default props
- [x] Render text, containers and buttons with stateful click handlers
- [ ] Form controls and input events in source previews
- [ ] Subscriptions in source previews
- [ ] Network commands in source previews
- [ ] Hydration in source previews
- [ ] Incremental updates in source previews
- [ ] Compile a complete Blood Web app to production Wasm in the browser

## FAQ

**Does the browser run real Blood?**

Yes. Blood's compiler and evaluator run as WebAssembly in a worker. Source
runs use an interpreter and a subset of the standard library. For native
builds, verification and performance measurements, use Blood's own tools.

**Can I use Blood Web for a production app?**

Build the app with Blood Web's tooling. Run Blood can mount a trusted
compiled island on an existing page. The editable [source preview](https://jakiestfu.github.io/run-blood/docs/#blood-web)
supports a smaller set of views and events.

**Does every visitor download the compiler?**

The module loader fetches it on the first source run, check, test or Web preview,
or when you call `preload()`. Pages using only compiled modules skip that download. The standalone file
always includes it.

**Where does shared code go?**

The REPL puts a snapshot in the URL fragment. Anyone with the link can read
it. Custom snippets open paused for review.

**Will my editor highlight Blood in HTML?**

Install [Run Blood for HTML](packages/vscode/) for inline Blood in VS Code.
For standalone files, use [Blood's own extension](https://github.com/anomalyco/blood/tree/dev/editors/textmate).
The guide and REPL use the same upstream grammar through Shiki.

[Documentation](https://jakiestfu.github.io/run-blood/docs/) · [Maintenance](docs/maintenance.md) · [MIT license](LICENSE) · [Upstream notices](https://github.com/anomalyco/blood/blob/v0.0.29/THIRD-PARTY-NOTICES.md)
