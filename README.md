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
**For deployed apps**, [compile ahead of time](#build-ahead-of-time) with Vite
or Node. Visitors download the app’s Wasm and skip the compiler and LLVM.

## Features

- Run inline `text/blood` scripts, load `.blood` files with `src` and share libraries.
- Mount Blood Web apps from source or precompiled Wasm. The renderer loads on demand.
- Build the same scripts ahead of time with [Vite](packages/vite/) or [Node](site/docs/guide.mdx#build-with-node).
- Start from a prepared standard library and reuse common LLVM objects on the first command build.
- Reuse a live compiler across script tags, API calls and REPL edits on browsers with JSPI.
- [Cache compiled programs and LLVM objects](#performance) across reloads.
- Check code, run tests, get file and line diagnostics or cancel a run through the TypeScript API.
- Edit multiple files in the [REPL](https://jakiestfu.github.io/run-blood/repl/), embed it or share a working example by URL.

<p align="center">
  <a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/hero.jpg" width="640" alt="Run Blood with inline, external file and Blood Web examples. The inline example computes 6 times 7."></a>
</p>

## Performance

<!-- benchmark -->
Three fresh browser sessions with local assets · Chromium 159 · macOS arm64

| Browser benchmark | Median | Measured interval |
| --- | ---: | --- |
| Page boot | **34.5 ms** | Navigation to page load with Run ready |
| Prebuilt cold start | **22.7 ms** | First click on Run through output, including Wasm loading |
| Warm start | **7.0 ms** | Second click through output |
| Reload | **37.1 ms** | Page reload through first output |
| Source cold start | **3.59 s** | First run of the same source with an empty compiler cache |
<!-- end benchmark -->

The [benchmark](scripts/benchmark.ts) runs the same `6 * 7` example both ways
and checks that Node and the browser emit identical bytes. The homepage loads
a **26 KiB Wasm command**. The REPL compiles editable source locally.

The [compiler benchmark](docs/maintenance.md#compiler-budgets) isolates the
build step. The first command went from **6.18 s to 3.76 s** on this machine.
The [prepared library](docs/compiler-snapshots.md) brings the combined Blood
and LLVM download from 33 MiB to 44 MiB. Timings exclude internet transfer.
A slower connection can outweigh the compilation savings.

Editing one number after four seconds idle took **274 ms**. Compiling the
Blood Web scorekeeper from source still took **12.25 s** after the command
builds. The homepage prebuilds all three examples.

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

The CDN examples follow npm’s latest release. Pin [0.5.0](https://unpkg.com/run-blood@0.5.0/dist/auto.js) for a repeatable deployment.
During 0.x, interfaces and shared links can change between releases.
For bundlers, install `run-blood` and import `run-blood/auto` or use the [JavaScript API](https://jakiestfu.github.io/run-blood/docs/#javascript-api).

## Build ahead of time

Keep the same `text/blood` tags. The [Vite plugin](packages/vite/) leaves
development builds alone and replaces local programs with content-hashed
Wasm URLs during `vite build`. The [Node API](site/docs/guide.mdx#build-with-node)
works with other site generators. Neither requires an installed Blood CLI.

In a Vite 8 project, install the runtime and the optional build plugin.

```sh
npm install run-blood
npm install -D vite-plugin-run-blood
```

Import `run-blood/auto` in your browser entry. Enable the plugin in `vite.config.ts`.

```ts
import { defineConfig } from "vite";
import blood from "run-blood/vite";

export default defineConfig({ plugins: [blood()] });
```

The default production loader omits about **44 MiB** of compiler assets.
Use `blood({ compiler: true })` to run new source via `window.RunBlood` in
production. See the [example](examples/vite/) and [build guide](site/docs/guide.mdx#build-with-vite).

## How it works

Node and the browser share one compilation pipeline. Both produce Wasm for the same browser hosts.

```mermaid
flowchart TD
    Source["Inline or external Blood"] -->|Ahead of time| Build["Vite or Node"]
    Source -->|In the browser| Loader["Run Blood"]
    Build --> Compiler["Blood compiler and prepared std"]
    Loader -->|Cache miss| Compiler
    Compiler --> LLVM["Reuse matching objects, compile and link with LLVM"]
    LLVM --> Wasm["WebAssembly"]
    Loader -->|Cache hit| Wasm
    Built["Precompiled .wasm URL"] --> Wasm
    Wasm --> Command["WASI · text and JSON"]
    Wasm --> App["Blood Web · DOM and events"]
```

See [architecture.md](architecture.md) for the full pipeline, responsibilities and host limits.

## Feature matrix

Checked items describe the workspace build. [Compatibility checks](https://github.com/jakiestfu/run-blood/actions/workflows/compat.yml)
compare the [pinned versions](packages/run-blood/upstream.json) with new Blood
releases and Blood Web revisions. The two projects are versioned independently.

### Browser integration

- [x] Script tags, external files, shared libraries, dynamic scans and output events
- [x] Ahead-of-time builds for commands and Blood Web with Vite or Node
- [x] Prepared standard library and bundled common LLVM objects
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

**Do I need a build step?**

Only if you want ahead-of-time compilation. The CDN loader still runs
source directly. Use a production build for known programs and the browser
compiler when visitors write the code.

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
