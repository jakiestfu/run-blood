# Run Blood

[![npm version](https://img.shields.io/npm/v/run-blood?style=flat-square&color=dc1f3a)](https://www.npmjs.com/package/run-blood)
[![MIT license](https://img.shields.io/github/license/jakiestfu/run-blood?style=flat-square&color=dc1f3a)](https://github.com/jakiestfu/run-blood/blob/main/LICENSE)

**The easiest way to run Blood in the browser.**

Use a script tag or call the JavaScript API. run-blood loads the official
[Blood](https://github.com/anomalyco/blood) compiler in your browser and
[Blood Web](https://github.com/anomalyco/blood-web) for interactive apps.
For faster startup, [compile ahead of time](#faster-startup-for-fixed-programs) with Node or Vite.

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
Use `src="./main.blood"` to load a file over HTTP or HTTPS. If the program
calls `math.add`, run-blood automatically loads `math.blood` beside it.
[See the two files](https://github.com/jakiestfu/run-blood/tree/main/examples/files).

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
Use `ready()` to wait for the initial scan or `whenMounted("#app")` to
get a specific island. Apps can [exchange JSON messages](https://jakiestfu.github.io/run-blood/docs/#exchange-messages)
with JavaScript through `send()` and `on()`. Only run trusted code.

Pass `{ onProgress: phase => console.log(phase) }` to `run` to follow the
[compiler stages](https://jakiestfu.github.io/run-blood/docs/#show-progress).
Cached programs go straight to `running`.

## Faster startup for fixed programs

The core package includes [`run-blood/build`](https://jakiestfu.github.io/run-blood/docs/#build-with-node)
for Node. Save the compiled Wasm with your site so visitors can skip the
compiler download. For Vite, install [`vite-plugin-run-blood`](https://www.npmjs.com/package/vite-plugin-run-blood)
as a dev dependency and import it from `run-blood/vite`. With the plugin
enabled you can also import an app directly.

```ts
/// <reference types="run-blood/client" />
import { mount } from "run-blood";
import counter from "./counter.blood";

await mount("#counter", counter, { load: "visible" });
```

The plugin omits the compiler archives for fixed programs in production.
Use `blood({ compiler: true })` if the page also compiles new source.
Importing `run-blood/repl` includes the archives so readers can edit programs.

## Embed the REPL

Import the native editor once in your browser entry point.

```js
import "run-blood/repl";
```

```html
<blood-repl style="display:block;height:480px"></blood-repl>
```

```js
const repl = document.querySelector("blood-repl");
repl.examples = {
  Answer: "namespace demo\npub fn main() -> i64 { 6 * 7 }",
  Greeting: 'namespace hello\npub fn main() -> str { "Hello!" }'
};
repl.options = { onProgress: phase => console.log(phase) };
```

Use `repl.source` for a single program or `repl.examples` for a dropdown.
Readers press Run to start. To run from JavaScript, use `await repl.run()`.
`repl.options` accepts the same options as `run`, `test` and `mount`.
Assign `repl.files` for multiple tabs. Shadow DOM keeps styles local.
Only run trusted code since it executes on the page’s origin.

[Component options and examples](https://jakiestfu.github.io/run-blood/docs/#embed-the-editor)

For repeatable deployments, pin the CDN loader to the exact version you tested
or install an exact npm version. When self-hosting, deploy all runtime assets
from the same build. Interfaces can change between 0.x releases.

[MIT license](https://github.com/jakiestfu/run-blood/blob/main/LICENSE) · [Source](https://github.com/jakiestfu/run-blood/tree/main/packages/run-blood)
