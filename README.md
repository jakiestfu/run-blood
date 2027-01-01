<div align="center">

<a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/run-blood.svg" alt="Run Blood" width="360"></a>

**The easiest way to run Blood in the browser.**

[![npm version](https://img.shields.io/npm/v/run-blood?style=flat-square&color=dc1f3a)](https://www.npmjs.com/package/run-blood)
[![Blood 0.0.30](https://img.shields.io/badge/Blood-v0.0.30-dc1f3a?style=flat-square)](https://github.com/anomalyco/blood/releases/tag/v0.0.30)
[![Blood Web 8c85c3e7](https://img.shields.io/badge/Blood_Web-8c85c3e7-dc1f3a?style=flat-square)](https://github.com/anomalyco/blood-web/commit/8c85c3e72a82c64792a0ede1a312526b9948f596)
[![MIT license](https://img.shields.io/github/license/jakiestfu/run-blood?style=flat-square&color=dc1f3a)](https://github.com/jakiestfu/run-blood/blob/main/LICENSE)
[![Build status](https://img.shields.io/github/actions/workflow/status/jakiestfu/run-blood/pages.yml?branch=main&style=flat-square&label=build)](https://github.com/jakiestfu/run-blood/actions/workflows/pages.yml)

[Website](https://jakiestfu.github.io/run-blood/) · [Open the REPL](https://jakiestfu.github.io/run-blood/repl/) · [Architecture](architecture.md) · [Docs](https://jakiestfu.github.io/run-blood/docs/) · [npm](https://www.npmjs.com/package/run-blood) · [Examples](examples/) · [Features](#features) · [Performance](#performance) · [FAQ](#faq)

</div>

Run Blood is a thin, unofficial browser runtime for [Blood](https://github.com/anomalyco/blood)
and [Blood Web](https://github.com/anomalyco/blood-web). It loads your files, runs the
official compiler locally and hands interactive components to Blood Web.

**For examples and playgrounds**, put Blood source directly in HTML.
**For deployed apps**, mount trusted, precompiled WebAssembly so visitors can skip the compiler download.

## Features

- Run inline `text/blood` scripts, load `.blood` files with `src` and share libraries.
- Mount Blood Web apps from source or precompiled Wasm. The renderer loads on demand.
- Index the standard library once per live session and reuse it across script tags, API calls and REPL edits.
- [Cache compiled programs and LLVM objects](#performance) across reloads.
- Check code, run tests, get file and line diagnostics or cancel a run through the TypeScript API.
- Edit multiple files in the [REPL](https://jakiestfu.github.io/run-blood/repl/), embed it or share a working example by URL.

<p align="center">
  <a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/hero.jpg" width="640" alt="Run Blood with inline, external file and Blood Web examples. The inline example computes 6 times 7."></a>
</p>

## Performance

<!-- benchmark -->
Three fresh browser sessions with local assets · Chromium 159 · macOS arm64

| Homepage benchmark | Median | Measured interval |
| --- | ---: | --- |
| Page boot | **23.2 ms** | Navigation to page load with Run ready |
| Cold start | **6.17 s** | First click on Run through output, including compilation |
| Warm start | **7.3 ms** | Second click through output, reusing compiled Wasm |
| Reload | **45.9 ms** | Page reload through output, restoring Wasm from storage |
<!-- end benchmark -->

The [benchmark](scripts/benchmark.ts) runs the inline `6 * 7` example in the
current build. Timings exclude internet latency. On a miss the loader fetches
Blood (11 MiB) and LLVM (22 MiB) in parallel. An exact cache hit skips both
downloads. Precompiled apps skip both even on the first visit.

In the [edit benchmark](docs/maintenance.md#compiler-budgets), changing a
number after a four-second pause took **259 ms** to compile. The compiler
reused its [live standard-library index](docs/compiler-snapshots.md) and
the linker reused unchanged LLVM objects.

[CI results](https://github.com/jakiestfu/run-blood/actions/workflows/pages.yml) ·
[Methodology](docs/maintenance.md#homepage-benchmarks) ·
Reproduce with `pnpm build:site && pnpm benchmark`.

## Getting started

Add the module loader once. This example uses the latest npm release from [UNPKG](https://unpkg.com/) and displays **42**.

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

### Deploy a precompiled component

With the same loader, use a `.wasm` URL to skip compilation. This [counter](https://jakiestfu.github.io/run-blood/repl/#example=counter) starts at 10.

```html
<blood-app src="https://jakiestfu.github.io/run-blood/counter.wasm" start="10"></blood-app>
```

The CDN examples follow npm’s latest release. Pin [0.4.0](https://unpkg.com/run-blood@0.4.0/dist/auto.js) for a repeatable deployment.
During 0.x, interfaces and shared links can change between releases.
For bundlers, install `run-blood` and import `run-blood/auto` or use the [JavaScript API](https://jakiestfu.github.io/run-blood/docs/#javascript-api).

## How it works

Run Blood compiles source to WebAssembly locally. Prebuilt modules skip compilation.

```mermaid
flowchart TD
    Source["Inline or external Blood"] --> Loader["Run Blood"]
    Loader -->|Cache miss| Compiler["Blood compiler and std"]
    Compiler --> LLVM["Clang and LLD in a worker"]
    LLVM --> Wasm["WebAssembly"]
    Loader -->|Memory or storage hit| Wasm
    Built["Precompiled Wasm"] --> Wasm
    Wasm --> Command["WASI · text and JSON"]
    Wasm --> App["Blood Web · DOM and events"]
```

See [architecture.md](architecture.md) for the full pipeline, responsibilities and host limits.

## Feature matrix

Checked items describe Run Blood 0.4.0. [Compatibility checks](https://github.com/jakiestfu/run-blood/actions/workflows/compat.yml)
compare the [pinned versions](packages/run-blood/upstream.json) with new Blood
releases and Blood Web revisions. The two projects are versioned independently.

### Browser integration

- [x] Script tags, external files, shared libraries, dynamic scans and output events
- [x] Automatic Blood Web detection and on-demand loading
- [x] [Incremental builds](architecture.md#automatic-incremental-compilation) with a live standard-library index on browsers with JSPI
- [x] Persistent Wasm and LLVM object caches, including on browsers without JSPI
- [x] TypeScript API for compilation, checking, diagnostics, cancellation, testing and editable projects
- [x] [REPL and embeds](https://jakiestfu.github.io/run-blood/docs/#repl-and-embeds) with multi-file editing, diagnostic jumps, shareable URLs and HTML export
- [x] Local files, public GitHub files and Gists opened for review
- [x] [Shiki highlighting](docs/highlighting.md), [VS Code extension](packages/vscode/) and an external formatter interface

### Blood

- [x] Browser compilation with Blood, the upstream standard library, Clang and LLD
- [x] Native command output and `u8` exit status
- [x] Unit tests and parameterized tests through Blood's VM runner
- [x] [100 standard library examples](docs/stdlib.md) match native Blood in CLI-built and browser-built Wasm
- [x] [Precompiled WASI commands](examples/wasm/) with text or JSON input and output

### Blood Web

- [x] Compile `web.App.from` components locally or mount trusted precompiled v4 islands
- [x] Pass props, update attributes and unmount automatically with `<blood-app>`
- [x] Preserve state across clicks and focus across [form updates](examples/web/field.blood)
- [x] Timers, HTTP requests, error handling and local storage
- [x] Hydrate server-rendered HTML and attach events to existing controls

### Browser compatibility

[Browser checks](docs/maintenance.md#browser-compatibility) cover source compilation and Blood Web integration.

- [x] Chrome, Firefox and Playwright WebKit
- [x] Touch input with emulated Pixel 7 and iPhone 15 profiles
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

**Where does shared code go?**

The REPL puts a snapshot in the URL fragment. Anyone with the link can read
it. Custom snippets open paused for review.

**Will my editor highlight Blood in HTML?**

Install [Run Blood for HTML](packages/vscode/) for inline Blood in VS Code.
For standalone files, use [Blood's own extension](https://github.com/anomalyco/blood/tree/dev/editors/textmate).
The guide and REPL use the same upstream grammar through Shiki.

[Workspace packages](packages/) · [Maintenance](docs/maintenance.md)

## License

[MIT](LICENSE). Bundled tools retain their [upstream licenses](packages/run-blood/TOOLCHAIN-NOTICES.md).
