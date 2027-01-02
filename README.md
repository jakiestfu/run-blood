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

Put [Blood](https://github.com/anomalyco/blood) in a script tag and open the page.
run-blood loads the official compiler, resolves local files and runs the resulting
WebAssembly in your browser. [Blood Web](https://github.com/anomalyco/blood-web)
handles rendering and events for interactive apps.

[Try the scorekeeper](https://jakiestfu.github.io/run-blood/repl/#example=score).
Click **+5**, change the starting score in `score.blood`, then press **Run**.

<p align="center">
  <a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/hero.jpg" width="640" alt="The homepage editor showing score.blood and a running Blood Web scorekeeper."></a>
</p>

## Features

- **Run existing files.** Use inline code or `src`. [Local namespaces](examples/files/) resolve automatically.
- **Mount a [Blood Web app](examples/web/).** Pass props from HTML or [exchange messages](examples/messages/) with JavaScript.
- **Edit and share.** [Open the REPL](https://jakiestfu.github.io/run-blood/repl/), share a project by URL or [embed the editor](https://jakiestfu.github.io/run-blood/docs/#embed-the-editor) with `<blood-repl>`.
- **Check your code.** Get compiler diagnostics with source locations and run unit tests from [JavaScript](https://jakiestfu.github.io/run-blood/docs/#javascript-api).
- **Reuse compiler work.** [Incremental compilation](architecture.md#automatic-incremental-compilation) speeds up edits. Cached programs can run again after a reload.
- **Skip the compiler download in production.** [Build ahead of time](#build-ahead-of-time) with Node or Vite.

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

The first run downloads about **44 MiB** of compiler files. Compilation happens
locally. Only run trusted code and pin the version you tested before deploying.

### External files and Blood Web

Keep the loader above. To run a file, serve the page and `main.blood` over HTTP or HTTPS.

```html
<script type="text/blood" src="./main.blood"></script>
```

If `main.blood` calls `math.add`, run-blood loads `math.blood` beside it.
[See both files](examples/files/).

To put an interactive app in a specific container, save the
[scorekeeper](examples/web/score.blood) beside the page and use these tags.

```html
<div id="app"></div>
<script type="text/blood" src="./score.blood" data-mount="#app"></script>
```

### JavaScript

Run `npm install run-blood` in your web project. Import `run-blood/auto` to
scan script tags or call [the API](https://jakiestfu.github.io/run-blood/docs/#javascript-api) directly.

```ts
import { run } from "run-blood";

const result = await run("namespace math\npub fn main() -> i64 { 6 * 7 }");
console.log(result); // "42"
```

## Build ahead of time

For a fixed program, compile once and serve the resulting Wasm. Visitors skip
the compiler download and get [a faster first run](#performance).

- In [Node](https://jakiestfu.github.io/run-blood/docs/#build-with-node), import `precompile` from `run-blood/build`. It comes with the core package.
- [Vite](packages/vite/) uses the optional `vite-plugin-run-blood` package. Import the plugin from `run-blood/vite` to compile local script tags and [`.blood` imports](examples/vite/) during production builds.

The [project site](apps/site/) uses both approaches. Vite precompiles the
[homepage controls](apps/site/home/toolbar.blood), [docs navigation](apps/site/components/navigation.blood)
and [REPL interface](apps/site/repl/editor.blood). When you edit a program,
run-blood compiles your changes in the browser.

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

run-blood is a thin layer between Blood and the browser. Blood checks your
code and generates LLVM IR. LLVM produces WebAssembly. run-blood loads
the program and gives it access to standard streams or the Blood Web runtime.

```mermaid
flowchart TD
    Source["Blood source"] --> Browser["run-blood in the browser"]
    Browser -->|Cached| Wasm["WebAssembly"]
    Browser -->|First compile| Compiler["Blood compiler and LLVM"]
    Source -->|Optional build| Node["Node or Vite"]
    Node --> Compiler
    Compiler --> Wasm
    Wasm --> Command["WASI worker · standard streams"]
    Wasm --> App["Blood Web · DOM and events"]
```

See [architecture.md](architecture.md) for the pipeline, caching and host limits.

## Feature matrix

[Compatibility checks](https://github.com/jakiestfu/run-blood/actions/workflows/compat.yml)
compare the [pinned versions](packages/run-blood/upstream.json) with new Blood
releases and Blood Web revisions. The two projects are versioned independently.

### Browser integration

- [x] [Script tags](https://jakiestfu.github.io/run-blood/docs/#script-tags), automatic imports, explicit libraries and dynamic scans
- [x] [JavaScript API](https://jakiestfu.github.io/run-blood/docs/#javascript-api) with progress, cancellation, diagnostics and editable projects
- [x] On-demand Blood Web loading, incremental builds on browsers with JSPI and persistent caches
- [x] Ahead-of-time builds with Node and Vite
- [x] [REPL](https://jakiestfu.github.io/run-blood/repl/) with file tabs, GitHub and Gist imports, shareable URLs and HTML export
- [x] [`<blood-repl>`](https://jakiestfu.github.io/run-blood/docs/#embed-the-editor) with scoped styles, an example picker and shared JavaScript options
- [x] [Shiki highlighting](docs/highlighting.md) and [VS Code extension](packages/vscode/)

### Blood

- [x] Browser compilation with Blood, the upstream standard library, Clang and LLD
- [x] Native command output and `u8` exit status
- [x] Unit tests and parameterized tests through Blood's VM runner
- [x] [100 standard library examples](docs/stdlib.md) match native Blood in CLI-built and browser-built Wasm
- [x] [Precompiled WASI commands](examples/wasm/) with text input and output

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

## FAQ

**Is this part of Blood?**

run-blood is an independent project. See the [Blood guides](https://github.com/anomalyco/blood/tree/dev/docs/guide)
for the language and the [Blood Web tutorial](https://github.com/anomalyco/blood-web/blob/dev/examples/docs/content/tutorial.md)
for building interactive apps.

**Do I need to install Blood?**

No. The loader downloads the compiler when needed. The optional Node build
uses the compiler shipped with `run-blood`.

**Why does the first example return `i64`?**

run-blood displays a script's return value for convenience. Native Blood
commands return `()` or a `u8` exit status and write their own output. See
[entry points](https://jakiestfu.github.io/run-blood/docs/#entry-points) for both forms.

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
