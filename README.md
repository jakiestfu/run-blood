<div align="center">

<a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/run-blood.svg" alt="Run Blood" width="360"></a>

**The easiest way to run Blood in the browser.**

[![npm version](https://img.shields.io/npm/v/run-blood?style=flat-square&color=dc1f3a)](https://www.npmjs.com/package/run-blood)
[![Blood 0.0.30](https://img.shields.io/badge/Blood-v0.0.30-dc1f3a?style=flat-square)](https://github.com/anomalyco/blood/releases/tag/v0.0.30)
[![Blood Web 8c85c3e7](https://img.shields.io/badge/Blood_Web-8c85c3e7-dc1f3a?style=flat-square)](https://github.com/anomalyco/blood-web/commit/8c85c3e72a82c64792a0ede1a312526b9948f596)
[![MIT license](https://img.shields.io/github/license/jakiestfu/run-blood?style=flat-square&color=dc1f3a)](https://github.com/jakiestfu/run-blood/blob/main/LICENSE)
[![Build status](https://img.shields.io/github/actions/workflow/status/jakiestfu/run-blood/pages.yml?branch=main&style=flat-square&label=build)](https://github.com/jakiestfu/run-blood/actions/workflows/pages.yml)

[Try it](https://jakiestfu.github.io/run-blood/) · [REPL](https://jakiestfu.github.io/run-blood/repl/) · [Docs](https://jakiestfu.github.io/run-blood/docs/) · [Architecture](architecture.md) · [Examples](examples/) · [Feature matrix](#feature-matrix) · [Changelog](CHANGELOG.md)

</div>

Put [Blood](https://github.com/anomalyco/blood) in a `<script type="text/blood">` tag.
run-blood loads the official compiler and LLVM in the browser, compiles
your code to WebAssembly (Wasm) and runs it on the page.
[Blood Web](https://github.com/anomalyco/blood-web) handles the DOM and events for interactive apps.

[Try the homepage editor](https://jakiestfu.github.io/run-blood/). Choose **Blood Web**,
open `score.blood` and change the starting score. Press **Run** to try your edit.

## Getting started

Save this as `index.html` and open it in a browser. The page displays **42**.

```html
<script type="module" src="https://unpkg.com/run-blood@latest/dist/auto.js"></script>
<body>
  <script type="text/blood">
    namespace math
    pub fn main() -> i64 { 6 * 7 }
  </script>
</body>
```

The first run downloads about **44 MiB** of compiler files. The browser
can reuse compiled programs across reloads. To skip that download for a
fixed program, [build it ahead of time](#build-ahead-of-time).

Use `@latest` to try the current release. Pin the exact version you tested for deployment. Only run code you trust.

### External files and Blood Web

Keep the loader and point the script at a file served over HTTP or HTTPS.

```html
<script type="text/blood" src="./main.blood"></script>
```

Save this as `main.blood` beside the page.

```blood
namespace demo
pub fn main() -> str { "Hello from main.blood" }
```

For a [multi-file program](examples/files/), call `math.add(20, 22)` from
`main.blood`. run-blood finds `namespace math` in `./math.blood` automatically.
Nested namespaces follow the same convention. `tools.math` maps to `./tools/math.blood`.

For an interactive example, save the [scorekeeper](examples/web/score.blood) as
`app.blood` and use these tags instead. Click **+5** to change the score from 10 to 15.

```html
<div id="app"></div>
<script type="text/blood" src="./app.blood" data-mount="#app"></script>
```

### JavaScript

Run `npm install run-blood` in your web project. Import `run-blood/auto` to
scan script tags or call [the API](https://jakiestfu.github.io/run-blood/docs/#javascript-api) directly.

```ts
import { run } from "run-blood";

const result = await run("namespace math\npub fn main() -> i64 { 6 * 7 }");
console.log(result); // "42"
```

## Features

- Run inline scripts or point `src` at a Blood file.
- [Load local namespaces automatically](https://jakiestfu.github.io/run-blood/docs/#load-blood-files) in the browser and Vite.
- [Show progress](https://jakiestfu.github.io/run-blood/docs/#show-progress) from the first compiler download through execution.
- Mount Blood Web apps with JSON props, immediately or [when visible](https://jakiestfu.github.io/run-blood/docs/#wait-for-a-mount).
- [Exchange messages](https://jakiestfu.github.io/run-blood/docs/#exchange-messages) between JavaScript and a mounted app.
- Check types, run tests and get diagnostics with filenames and line numbers.
- Reuse compiled programs across reloads and [unchanged work between edits](architecture.md#automatic-incremental-compilation).
- Edit and share projects in the [REPL](https://jakiestfu.github.io/run-blood/repl/). Embed the same editor with [`<blood-repl>`](packages/run-blood/README.md#embed-the-repl) from `run-blood/repl`.
- Precompile commands and apps with the core package or the optional Vite plugin.

<p align="center">
  <a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/hero.jpg" width="640" alt="The homepage editor showing the Blood Web scorekeeper and its file tabs."></a>
</p>

## Build ahead of time

If you know the program at deploy time, compile it once for **faster startup**.
Visitors skip the compiler download. Both paths run the same WebAssembly.

- **Node** · [`precompile` from `run-blood/build`](https://jakiestfu.github.io/run-blood/docs/#build-with-node)
  is part of the core package. Save the returned bytes as a `.wasm` file and load it from HTML.
- **Vite** · Install [`vite-plugin-run-blood`](packages/vite/) and import it from
  `run-blood/vite`. [Production builds](examples/vite/) replace local script tags with Wasm URLs.
  Or [import a `.blood` file](examples/vite/main.ts) and pass its URL to `mount` or `runWasm`.
  Use `blood({ compiler: true })` when production code also compiles source in the browser.

The [site](apps/site/) uses both paths. [Vite](apps/site/vite.config.ts) precompiles the
[homepage](apps/site/home.blood), [docs navigation](apps/site/components/navigation.blood)
and [REPL editor](apps/site/repl/editor.blood) with `run-blood/vite`. The editor uses
run-blood in the browser to compile the code you write.

## Performance

<!-- benchmark -->
Median of three fresh sessions per mode with local assets · Chromium 159 · macOS arm64

| Measurement | Browser compilation | Prebuilt Wasm | Interval |
| --- | ---: | ---: | --- |
| Page boot | **67.1 ms** | **71.8 ms** | Navigation until Run is ready |
| Cold start | **3.55 s** | **9.2 ms** | First click to output |
| Warm start | **4.8 ms** | **6.0 ms** | Second click to output |
| Reload | **52.6 ms** | **52.2 ms** | Reload through first output |
<!-- end benchmark -->

The [benchmark](scripts/benchmark.ts) checks that both paths produce identical
Wasm for `6 * 7`. The browser reuses the compiled program on subsequent runs.
These local timings exclude internet transfer. In a separate [10 Mbps test](docs/maintenance.md#homepage-benchmarks),
the CDN example took **41 seconds** to display its first result.

[Methodology](docs/maintenance.md#homepage-benchmarks) · [CI results](https://github.com/jakiestfu/run-blood/actions/workflows/pages.yml) · `pnpm build:site && pnpm benchmark`

## How it works

run-blood is a thin, unofficial layer that loads source, coordinates the
compiler and provides the browser interfaces for compiled programs.

```mermaid
flowchart TD
    Source["Blood source"] --> Browser["run-blood in the browser"]
    Browser -->|Cached| Wasm["WebAssembly"]
    Browser -->|First compile| Compiler["Blood compiler and LLVM"]
    Source -->|Optional build| Node["Node or Vite"]
    Node --> Compiler
    Compiler --> Wasm
    Wasm --> Command["WASI worker · text and JSON"]
    Wasm --> App["Blood Web · DOM and events"]
```

See [architecture.md](architecture.md) for the pipeline, caching and host limits.

## Feature matrix

[Compatibility checks](https://github.com/jakiestfu/run-blood/actions/workflows/compat.yml)
compare the [pinned versions](packages/run-blood/upstream.json) with new Blood
releases and Blood Web revisions. The two projects are versioned independently.

### Browser integration

- [x] Script tags, external files, dynamic scans, progress and output events
- [x] Automatic local namespace resolution, including nested dependencies and explicit libraries
- [x] Ahead-of-time builds for commands and Blood Web with Vite or Node
- [x] Prepared standard library and bundled common LLVM objects
- [x] Automatic Blood Web detection and on-demand loading
- [x] [Incremental builds](architecture.md#automatic-incremental-compilation) with a live standard-library index on browsers with JSPI
- [x] Persistent Wasm and LLVM object caches, including on browsers without JSPI
- [x] TypeScript API for compilation, checking, diagnostics, cancellation, testing and editable projects
- [x] [REPL and embeds](https://jakiestfu.github.io/run-blood/docs/#repl-and-embeds) with file tabs, diagnostic jumps, shareable URLs and HTML export
- [x] Native [`<blood-repl>`](https://jakiestfu.github.io/run-blood/docs/#embed-the-editor) with scoped styles, an [example picker](https://jakiestfu.github.io/run-blood/docs/#example-dropdown) and shared JavaScript options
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
- [x] Wait for script tags with `ready()` and individual apps with `whenMounted()`
- [x] Defer mounting with `data-load="visible"` and exchange JSON with `send()` and `on()`
- [x] Pass props, update attributes and unmount automatically with `<blood-app>`
- [x] Preserve state across clicks and focus across [form updates](examples/web/field.blood)
- [x] Timers, HTTP requests, error handling and local storage
- [x] Hydrate server-rendered HTML and attach events to existing controls

### Browser compatibility

[Browser checks](docs/maintenance.md#browser-compatibility) cover source compilation and Blood Web integration.

- [x] Chrome, Firefox and Playwright WebKit
- [x] Touch input with emulated Pixel 7 and iPhone 15 profiles
- [x] Foreground source compilation in desktop Safari and Mobile Safari on the iPhone 15 simulator
- [ ] Check memory use and startup on physical Android and iOS devices

### Scope and limits

| Area | Boundary |
| --- | --- |
| Standard library | The 100 examples cover selected inputs. Other functions may require unavailable host services. |
| WASI | Commands have standard streams and exit handling. Filesystems, sockets and subprocesses are outside this host. |
| Projects and builds | Local namespace paths resolve automatically. Use the Blood CLI to resolve package manifests and build native binaries. |
| Testing and verification | Run unit and parameterized tests in the browser. Use upstream tools for property tests and verification. |
| Formatting | Supply a formatter through the API. Built-in formatting depends on Blood. |

## FAQ

**Do I need to install Blood?**

No. The loader downloads the compiler when needed. The optional Node build
uses the compiler shipped with `run-blood`.

**Why does the first example return `i64`?**

run-blood displays a script's return value for convenience. Native Blood
commands return `()` or a `u8` exit status and write their own output. See
[entry points](apps/site/docs/guide.mdx#entry-points) for both forms.

**Where does shared code go?**

The REPL puts a snapshot in the URL fragment. Anyone with the link can read
it. Custom snippets open paused for review.

**Will my editor highlight Blood in HTML?**

Install the [VS Code extension](packages/vscode/) for inline Blood.
For standalone files, use [Blood's own extension](https://github.com/anomalyco/blood/tree/dev/editors/textmate).
The guide and REPL use the same upstream grammar through Shiki.

## Contributing

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Workspace packages](packages/) · [Maintenance](docs/maintenance.md)

GitHub Actions publishes [run-blood](https://www.npmjs.com/package/run-blood) and
[the Vite plugin](https://www.npmjs.com/package/vite-plugin-run-blood) to npm.

## License

[MIT](LICENSE). Bundled tools retain their [upstream licenses](packages/run-blood/TOOLCHAIN-NOTICES.md).
