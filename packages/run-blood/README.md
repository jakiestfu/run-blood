# Run Blood

[![npm version](https://img.shields.io/npm/v/run-blood?style=flat-square&color=dc1f3a)](https://www.npmjs.com/package/run-blood)
[![MIT license](https://img.shields.io/github/license/jakiestfu/run-blood?style=flat-square&color=dc1f3a)](https://github.com/jakiestfu/run-blood/blob/main/LICENSE)

**Run Blood programs in a browser with a script tag or a JavaScript import.**

[Documentation](https://jakiestfu.github.io/run-blood/docs/) · [REPL](https://jakiestfu.github.io/run-blood/repl/) · [Examples](https://github.com/jakiestfu/run-blood/tree/main/examples) · [Feature matrix](https://github.com/jakiestfu/run-blood#feature-matrix)

Run Blood is an unofficial runtime and loader. It runs [Blood](https://github.com/anomalyco/blood)
source in a WebAssembly worker and loads [Blood Web](https://github.com/anomalyco/blood-web)
on demand to mount interactive views.

## Features

- Run inline Blood, external files and shared libraries from HTML or JavaScript.
- Mount Blood Web apps from source or precompiled Wasm.
- Build ahead of time with [Vite](https://github.com/jakiestfu/run-blood/tree/main/packages/vite) or Node.
- Open a prepared standard library and reuse bundled LLVM objects on the first command build.
- Load Blood and LLVM in parallel and reuse compiled programs and unchanged LLVM objects across reloads.
- Check source, collect diagnostics, run tests and cancel work.
- [Compile incrementally](https://github.com/jakiestfu/run-blood/blob/main/architecture.md#automatic-incremental-compilation) across script tags, API calls and REPL edits with a live standard-library index on browsers with JSPI.

## Build ahead of time

Use `run-blood/build` from Node 24, or install `vite-plugin-run-blood` as
a dev dependency and import it from `run-blood/vite`. Vite replaces local
source tags with Wasm and omits the compiler assets from the automatic
loader. [Build examples](https://jakiestfu.github.io/run-blood/docs/#ahead-of-time-builds)
cover both options.

## Install

```sh
npm install run-blood
```

In a browser project with a bundler, import the function you need.

```ts
import { run } from "run-blood";

const result = await run("namespace math\npub fn main() -> i64 { 6 * 7 }");
console.log(result); // "42"
```

Use `test` to run a suite or `mount` to attach a trusted Blood Web app
from source or precompiled Wasm. See the [JavaScript API](https://jakiestfu.github.io/run-blood/docs/#javascript-api)
for options, diagnostics and cancellation.

The module also exports `compile`, `check`, `diagnostics`, `runFile`, `preload`, `createProject`,
`scan`, `highlight`, `format` (caller-supplied formatter), `runJSON` and
`runWasm`, plus `runWasmJSON` for JSON input and output with compiled commands.

## Getting started with a CDN

```html
<script type="module" src="https://unpkg.com/run-blood@latest/dist/auto.js"></script>
<body>
  <script type="text/blood">
    namespace math
    pub fn main() -> i64 { 6 * 7 }
  </script>
</body>
```

Use [the getting started examples](https://github.com/jakiestfu/run-blood#getting-started)
to load an external file or mount a Blood Web app.
[Architecture](https://github.com/jakiestfu/run-blood/blob/main/architecture.md)
describes how Blood and LLVM compile programs locally. Use `i64` for a displayed number. A `u8` returned from `main` is
an exit status. A nonzero status rejects with `exitCode` and `output`.

## Run script tags

Import the automatic loader once in your browser entry point.

```ts
import "run-blood/auto";
```

Put a program in the HTML or use `src="main.blood"` to load a file.

```html
<script type="text/blood">
  namespace hello
  pub fn main() -> str { "Hello from Blood!" }
</script>
```

The automatic loader also registers [`<blood-app>`](https://jakiestfu.github.io/run-blood/docs/#blood-app).
It handles insertion, removal and prop changes. The hosted counter exports
`rb_props` to accept JSON and individual attributes.

```html
<blood-app src="https://jakiestfu.github.io/run-blood/counter.wasm" start="10"></blood-app>
```

The loader detects conventional Blood Web apps and
compiled `.wasm` islands. Use `data-mount="#app"` to target an existing element.
The loader exposes `window.RunBlood`. See [Blood Web support](https://jakiestfu.github.io/run-blood/docs/#blood-web) for trusted island requirements.

For repeatable deployments, pin [the CDN loader](https://unpkg.com/run-blood@0.5.0/dist/auto.js)
or install an exact npm version. When self-hosting, deploy all runtime assets
from the same build. Interfaces can change between 0.x releases.

[MIT license](https://github.com/jakiestfu/run-blood/blob/main/LICENSE) · [Source](https://github.com/jakiestfu/run-blood/tree/main/packages/run-blood)
