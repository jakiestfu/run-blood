<div align="center">

<a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/run-blood.svg" alt="Run Blood" width="360"></a>

**The easiest way to run Blood in the browser.**

[![npm version](https://img.shields.io/npm/v/run-blood?style=flat-square&color=dc1f3a)](https://www.npmjs.com/package/run-blood)
[![Blood 0.0.29](https://img.shields.io/badge/Blood-v0.0.29-dc1f3a?style=flat-square)](https://github.com/anomalyco/blood/releases/tag/v0.0.29)
[![Blood Web 6584f92c](https://img.shields.io/badge/Blood_Web-6584f92c-dc1f3a?style=flat-square)](https://github.com/anomalyco/blood-web/commit/6584f92cfdea503d8c436a8d6c6c21040738aab4)
[![MIT license](https://img.shields.io/github/license/jakiestfu/run-blood?style=flat-square&color=dc1f3a)](https://github.com/jakiestfu/run-blood/blob/main/LICENSE)
[![Build status](https://img.shields.io/github/actions/workflow/status/jakiestfu/run-blood/pages.yml?branch=main&style=flat-square&label=build)](https://github.com/jakiestfu/run-blood/actions/workflows/pages.yml)

[Website](https://jakiestfu.github.io/run-blood/) · [Open the REPL](https://jakiestfu.github.io/run-blood/repl/) · [Architecture](architecture.md) · [Docs](https://jakiestfu.github.io/run-blood/docs/) · [npm](https://www.npmjs.com/package/run-blood) · [Examples](examples/) · [Features](#features) · [FAQ](#faq)

</div>

Run Blood is a thin, unofficial browser loader for Blood and Blood Web. [Blood](https://github.com/anomalyco/blood)
provides the compiler and standard library. [Blood Web](https://github.com/anomalyco/blood-web)
provides the UI framework and DOM renderer. Run Blood connects both to HTML.

## Features

- **Run Blood in HTML.** Write inline `text/blood`, load a `.blood` file with `src` or share libraries across scripts.
- **Mount Blood Web apps.** Load the renderer on demand for source apps and precompiled Wasm islands.
- **Compile incrementally.** Script tags, the JavaScript API and the REPL automatically reuse compiler work on supported browsers. Each run gets fresh program state.
- **Check and test code.** Get file and line diagnostics, run Blood tests and cancel work from JavaScript.
- **Share working examples.** Edit multiple files in the [REPL](https://jakiestfu.github.io/run-blood/repl/), share a URL or embed the editor in a page.

See the [feature matrix](#feature-matrix) for coverage and gaps.

<p align="center">
  <a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/hero.jpg" width="640" alt="The Run Blood homepage with an inline program that prints Hello from Blood!"></a>
</p>

## Getting started

Add the module loader once. This example uses [UNPKG](https://unpkg.com/) to load the latest npm release and displays **42**.

```html
<script type="module" src="https://unpkg.com/run-blood@latest/dist/auto.js"></script>
<body>
  <script type="text/blood">
    namespace math
    pub fn main() -> i64 { 6 * 7 }
  </script>
</body>
```

### Load a Blood file

Keep the loader and replace the inline program with a file reference.

```html
<script type="text/blood" src="./main.blood"></script>
```

Save this as `main.blood` beside the page and serve both over HTTP or HTTPS.

```blood
namespace demo
pub fn main() -> str { "Hello from main.blood" }
```

### Mount a Blood Web app

Save the [scorekeeper](https://github.com/jakiestfu/run-blood/blob/main/examples/web/score.blood) as `app.blood`. With the same loader, put this in the page body.

```html
<div id="app"></div>
<script type="text/blood" src="./app.blood" data-mount="#app"></script>
```

Click **+5** to change the score from 10 to 15. Blood Web handles events and updates the page.

**Which build am I using?** `@latest` follows npm. Pin [0.3.0](https://unpkg.com/run-blood@0.3.0/dist/auto.js) for repeatable deployments. Version 0.3.0 compiles Blood and Blood Web to WebAssembly in the browser. A `u8` return value from `main` is now an exit status.

[Try the REPL](https://jakiestfu.github.io/run-blood/repl/) · [Run tests](https://jakiestfu.github.io/run-blood/repl/#example=tests) · [Edit the counter](https://jakiestfu.github.io/run-blood/repl/#example=counter)

## How it works

Run Blood compiles source to WebAssembly locally. Prebuilt modules skip compilation.

```mermaid
flowchart TD
    Source["Inline or external Blood"] --> Loader["Run Blood"]
    Loader -->|Cache miss| Compiler["Blood compiler and std"]
    Compiler --> LLVM["Clang and LLD in a worker"]
    LLVM --> Wasm["WebAssembly"]
    Loader -->|Cache hit| Wasm
    Wasm --> Command["WASI · text and JSON"]
    Wasm --> App["Blood Web · DOM and events"]
```

See [architecture.md](architecture.md) for the full pipeline, responsibilities and host limits.
The [API guide](site/docs/guide.mdx) covers loading, compiling and mounting programs.

## Packages

| Workspace package | Purpose |
| --- | --- |
| [`run-blood`](packages/run-blood/) | Browser runtime and TypeScript API. Use named imports or `run-blood/auto` for script tags and `<blood-app>`. |
| [`@run-blood/shiki`](packages/shiki/) | Private build tool for highlighting Blood files and `text/blood` blocks inside HTML in the [MDX guide](site/docs/guide.mdx) and the optional browser highlighter. |
| [Run Blood for HTML](packages/vscode/) | [Download the VSIX](https://github.com/jakiestfu/run-blood/releases/download/v0.2.0/run-blood-html-0.2.0.vsix) for syntax highlighting in VS Code. |

## Feature matrix

Checked items describe Run Blood 0.3.0. Unchecked items are browser
compatibility checks we still plan to run. [Scope and limits](#scope-and-limits)
lists work that belongs to the upstream tools.

[Upstream compatibility runs](https://github.com/jakiestfu/run-blood/actions/workflows/compat.yml)
test the [pinned versions](packages/run-blood/upstream.json) against new
Blood releases and Blood Web revisions. Blood Web declares the compiler
it needs in `workspace.blood`. The two projects are versioned independently.

### What Run Blood adds

- [x] Inline programs, external files and shared libraries
- [x] On-demand compiler loading and automatic Blood Web detection
- [x] [Automatic incremental compilation](architecture.md#automatic-incremental-compilation) for script tags, JavaScript and the REPL, with full builds on browsers without JSPI
- [x] TypeScript API, cancellation, output targets and DOM events
- [x] Check source without running it and collect diagnostics across files
- [x] Preload the compiler, run a URL and manage editable projects from JavaScript
- [x] Scan dynamically inserted scripts and read JSON results in JavaScript
- [x] Configure playground layout, editor access, height and startup behavior
- [x] Highlight Blood and HTML on demand with Shiki
- [x] Connect an external formatter
- [x] [Full-screen REPL, editable embeds and shareable URLs](https://jakiestfu.github.io/run-blood/docs/#repl-and-embeds)
- [x] Local files, diagnostic jumps, HTML export and source downloads
- [x] [Syntax highlighting](docs/highlighting.md) for standalone Blood and inline HTML examples in the guide
- [x] Multi-file editing, project links and diagnostic jumps across files
- [x] [Import a public GitHub file](https://jakiestfu.github.io/run-blood/repl/#github=https://github.com/jakiestfu/run-blood/blob/main/examples/web/score.blood) or a Gist for review
- [x] Blood's TextMate grammar in the REPL and a VS Code extension for `text/blood`

### Running Blood source

- [x] Compile and run source locally with Blood, Clang and LLD
- [x] Preserve command output and `u8` exit status for native Blood entry points
- [x] [Multiple source files](https://jakiestfu.github.io/run-blood/docs/#load-blood-files) through script tags or the JavaScript API
- [x] Unit tests and parameterized tests through Blood's VM runner
- [x] Load the upstream standard library sources with their real memory and string runtime
- [x] Return executable bytes with `compile()` and cache successful builds
- [x] [100 standard library examples](docs/stdlib.md) match native Blood in both CLI-built and browser-built Wasm
- [x] `text.find` and `Vec.sort` in browser-compiled source
- [x] [Use `Map`, `Set` and `std.json.decode` in the REPL](https://jakiestfu.github.io/run-blood/repl/#example=collections)

### Precompiled Blood

- [x] Run a trusted [WASI command](https://jakiestfu.github.io/run-blood/docs/#run-a-precompiled-command) with text input and output
- [x] Exchange JSON with compiled commands using `runWasmJSON`
- [x] Use Blood's JSON decoder, maps and sets in [compiled code](examples/wasm/)

### Running Blood Web

- [x] Mount and unmount trusted, precompiled v4 Wasm islands
- [x] Mount `<blood-app>` on insertion, remount on prop changes and clean up on removal
- [x] Pass HTML attributes or JSON to compiled islands that export `rb_props`
- [x] Pass encoded props and preload Blood Web's network, host and motion features
- [x] Compile editable `web.App.from` components to Wasm locally
- [x] Use Blood Web’s renderer and event handling for both source and prebuilt islands
- [x] Keep component state and update the DOM across clicks
- [x] Handle text input and preserve focus across [form updates](examples/web/field.blood)
- [x] Schedule a timer with `App.listen` and `Subs.after`
- [x] Fetch a response, handle HTTP and network failures, and restore data from local storage
- [x] Hydrate server-rendered HTML in place and handle clicks on the original controls

### Browser compatibility

[Browser checks](docs/maintenance.md#browser-compatibility) cover source compilation and Blood Web integration.

- [x] Chrome, Firefox and Playwright WebKit
- [x] Touch input with emulated Pixel 7 and iPhone 15 profiles
- [x] Mobile Safari in the iOS 17.2 simulator, including the full-build fallback
- [x] Desktop Safari with precompiled WASI commands and Blood Web apps
- [ ] Verify source compilation in a foreground desktop Safari tab.
- [ ] Check memory use and startup on physical Android and iOS devices

### Scope and limits

| Area | Boundary |
| --- | --- |
| Standard library | The 100 examples cover selected inputs. Other functions may require unavailable host services. |
| WASI | Commands have standard streams and exit handling. Filesystems, sockets and subprocesses are outside this host. |
| Projects and builds | Supply source files directly. Use the Blood CLI to resolve package manifests and build native binaries. |
| Testing and verification | Run unit and parameterized tests in the browser. Use upstream tools for property tests and verification. |
| Formatting | Supply a formatter through the API. Built-in formatting depends on Blood. |

## FAQ

**Does the browser run real Blood?**

Yes. Blood checks your source and generates LLVM IR.
Clang and LLD turn it into WebAssembly. Blood's VM handles unit tests only.

**Why does the first example return `i64`?**

Run Blood displays a script's return value for convenience. Native Blood
commands return `()` or a `u8` exit status and write their own output. See
[entry points](site/docs/guide.mdx#entry-points) for both forms.

**Can I use Blood Web for a production app?**

Yes. Prebuild trusted islands with Blood Web's tooling to keep the browser compiler
out of the page download. Run Blood mounts them with the upstream renderer.

**Does every visitor download the compiler?**

The module loader downloads the Blood compiler on first use. Compiling a program
also loads Clang. Pages using only prebuilt modules skip both downloads.
The standalone bundle includes both.

**Where does shared code go?**

The REPL puts a snapshot in the URL fragment. Anyone with the link can read
it. Custom snippets open paused for review.

**Will my editor highlight Blood in HTML?**

Install [Run Blood for HTML](packages/vscode/) for inline Blood in VS Code.
For standalone files, use [Blood's own extension](https://github.com/anomalyco/blood/tree/dev/editors/textmate).
The guide and REPL use the same upstream grammar through Shiki.

[Documentation](https://jakiestfu.github.io/run-blood/docs/) · [Maintenance](docs/maintenance.md) · [MIT license](LICENSE) · [Upstream notices](https://github.com/anomalyco/blood/blob/v0.0.29/THIRD-PARTY-NOTICES.md)
