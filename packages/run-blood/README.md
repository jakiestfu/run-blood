# Run Blood

[![npm version](https://img.shields.io/npm/v/run-blood?style=flat-square&color=dc1f3a)](https://www.npmjs.com/package/run-blood)
[![MIT license](https://img.shields.io/github/license/jakiestfu/run-blood?style=flat-square&color=dc1f3a)](https://github.com/jakiestfu/run-blood/blob/main/LICENSE)

**Run Blood programs in a browser with a script tag or a JavaScript import.**

[Documentation](https://jakiestfu.github.io/run-blood/docs/) · [REPL](https://jakiestfu.github.io/run-blood/repl/) · [Examples](https://github.com/jakiestfu/run-blood/tree/main/examples) · [Feature matrix](https://github.com/jakiestfu/run-blood#feature-matrix)

Run Blood is an unofficial runtime and loader. It runs [Blood](https://github.com/anomalyco/blood)
source in a WebAssembly worker and loads [Blood Web](https://github.com/anomalyco/blood-web)
on demand to mount interactive views.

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

Use `test` to run a suite or `mount` to attach a Blood Web preview or a
trusted, precompiled Wasm island. See the [JavaScript API](https://jakiestfu.github.io/run-blood/docs/#javascript-api)
for options, diagnostics and cancellation.

Version 0.2.0 also exports `check`, `diagnostics`, `runFile`, `preload`, `createProject`,
`scan`, `highlight`, `format` (caller-supplied formatter), `runJSON` and
`runWasm`, plus `runWasmJSON` for JSON input and output with compiled commands.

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
The loader exposes `window.RunBlood` and keeps `window.BloodInline` as an alias.
The [hosted loader](https://jakiestfu.github.io/run-blood/docs/#quick-start)
tracks the repository's main branch. [Blood Web support](https://jakiestfu.github.io/run-blood/docs/#blood-web)
covers a subset of the framework for source previews.

[MIT license](https://github.com/jakiestfu/run-blood/blob/main/LICENSE) · [Source](https://github.com/jakiestfu/run-blood/tree/main/packages/run-blood)
