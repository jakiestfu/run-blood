# Run Blood

[![npm version](https://img.shields.io/npm/v/run-blood?style=flat-square&color=dc1f3a)](https://www.npmjs.com/package/run-blood)
[![MIT license](https://img.shields.io/github/license/jakiestfu/run-blood?style=flat-square&color=dc1f3a)](https://github.com/jakiestfu/run-blood/blob/main/LICENSE)

Compile [Blood](https://github.com/anomalyco/blood) to WebAssembly in the browser.
Use a script tag or call the JavaScript API. run-blood loads
[Blood Web](https://github.com/anomalyco/blood-web) for interactive apps.

[Documentation](https://jakiestfu.github.io/run-blood/docs/) · [REPL](https://jakiestfu.github.io/run-blood/repl/) · [Examples](https://github.com/jakiestfu/run-blood/tree/main/examples)

## In HTML

```html
<script type="module" src="https://unpkg.com/run-blood@latest/dist/auto.js"></script>
<body>
  <script type="text/blood">
    namespace math
    pub fn main() -> i64 { 6 * 7 }
  </script>
</body>
```

The page displays **42**. An uncached first run downloads about 44 MiB
for Blood and LLVM. The browser can cache compiled Wasm across reloads.
Use `src="./main.blood"` to load a file over HTTP or HTTPS.

## With npm

```sh
npm install run-blood
```

In a browser project, import `run-blood/auto` to scan script tags or use
[the JavaScript API](https://jakiestfu.github.io/run-blood/docs/#javascript-api) directly.

```ts
import { run } from "run-blood";

const result = await run("namespace math\npub fn main() -> i64 { 6 * 7 }");
console.log(result); // "42"
```

Use `check` for type checking, `test` for unit tests and `mount` for a
[Blood Web app](https://jakiestfu.github.io/run-blood/docs/#blood-web).
Only run trusted code.

Pass `{ onProgress: phase => console.log(phase) }` to `run` to follow the
[compiler stages](https://jakiestfu.github.io/run-blood/docs/#show-progress).
Cached programs go straight to `running`.

## Faster startup for fixed programs

The core package includes [`run-blood/build`](https://jakiestfu.github.io/run-blood/docs/#build-with-node)
for Node. Save the compiled Wasm with your site so visitors can skip the
compiler download. For Vite, install [`vite-plugin-run-blood`](https://www.npmjs.com/package/vite-plugin-run-blood)
as a dev dependency and import it from `run-blood/vite`.

For repeatable deployments, pin [the CDN loader](https://unpkg.com/run-blood@0.6.0/dist/auto.js)
or install an exact npm version. When self-hosting, deploy all runtime assets
from the same build. Interfaces can change between 0.x releases.

[MIT license](https://github.com/jakiestfu/run-blood/blob/main/LICENSE) · [Source](https://github.com/jakiestfu/run-blood/tree/main/packages/run-blood)
