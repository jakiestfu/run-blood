# Run Blood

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

The [hosted loader](https://jakiestfu.github.io/run-blood/docs/#quick-start)
tracks the repository's main branch. It detects conventional Blood Web apps.
With npm 0.1.1, specify `data-package="blood-web" data-mount="#app"` and
provide a matching element. [Blood Web support](https://jakiestfu.github.io/run-blood/docs/#blood-web)
covers a subset of the framework for source previews.

[MIT license](https://github.com/jakiestfu/run-blood/blob/main/LICENSE) · [Source](https://github.com/jakiestfu/run-blood/tree/main/packages/run-blood)
