<div align="center">

<a href="https://jakiestfu.github.io/blood-script/"><img src="docs/assets/blood-script.svg" alt="Blood Script" width="360"></a>

**The easiest way to run Blood in the browser.**

[Website](https://jakiestfu.github.io/blood-script/) · [Get started](#get-started) · [JavaScript API](#javascript-api) · [Examples](examples/) · [Download](https://jakiestfu.github.io/blood-script/blood.js)

</div>

[![Blood Script running a live inline Blood program in the browser](docs/assets/hero.jpg)](https://jakiestfu.github.io/blood-script/)

## Get started

Paste this into an HTML file and open it in a browser. One script tag
loads the runtime. The next runs [Blood](https://blood-lang.org/) and
prints `Hello from Blood!` below it.

```html
<!doctype html>
<meta charset="utf-8">
<title>Blood Script</title>
<script defer src="https://jakiestfu.github.io/blood-script/blood.js"></script>
<body>
  <script type="text/blood">
    namespace hello
    pub fn main() -> str { "Hello from Blood!" }
  </script>
</body>
```

Blood Script is an unofficial project. The compiler runs locally in a
Web Worker. Your code stays in the browser.

## Build for a public site

Build on Apple silicon (macOS 15+) or Linux (x64 or arm64) with Node 24,
pnpm 12.9.1 and tar.

```sh
pnpm install --frozen-lockfile
pnpm build
```

Upload **`dist/blood.js`** to your site or CDN and point the script tag
above to it. This single file (about 8.9 MiB) includes the compiler, standard
library and notices. It makes no additional compiler requests.

The build also generates the npm module and its TypeScript declarations.
The first build downloads about 360 MiB of verified archives from
[Anomaly's Blood repository](https://github.com/anomalyco/blood/tree/v0.0.26)
and the [WASI SDK](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-35).
It compiles the evaluator from source and can take several minutes.
Later builds reuse it from `.cache/blood/`. Site visitors only need a browser.

## Use with a bundler

Run `pnpm dev` to try the [Vite example](examples/vite) in this workspace.
To install the unpublished package in another app, run
`pnpm pack --pack-destination dist` in the repository, then run this in
your app.

```sh
npm install /path/to/blood-script/dist/blood-script-0.1.0.tgz
```

For the same inline tag behavior as the standalone script, add this import
to your browser entry point.

```ts
import "blood-script/auto";
```

### JavaScript API

For a button or editor, import the programmatic API. This entry leaves
the DOM and globals alone.

```ts
import { run } from "blood-script";

const result = await run(`
  namespace math
  pub fn main() -> i64 { 6 * 7 }
`);
console.log(result); // "42"
```

The npm package ships one separate 6.6 MiB `compiler.wasm.gz` asset and
excludes the standalone bundle. Vite handles the asset automatically.
Other bundlers need support for `new URL("./compiler.wasm.gz", import.meta.url)`.
The first valid call loads the asset from your site. Calls share the
compiled module and can retry a failed load. Keep `dist/notices/` with
the compiler when distributing it separately.

## Runtime behavior

- The standalone script and `blood-script/auto` install
  `window.BloodInline.run` and scan the page once when the DOM is ready.
  Each inline tag is a complete program with a namespace and public `main`.
- Tags run in order. Each result appears as plain text in a
  `<pre class="blood-output">` after its tag. Errors add the `blood-error`
  class and execution continues with the next tag.
- `run(source)` returns a `Promise<string>` and rejects on invalid input,
  compiler diagnostics or worker failure. Call it for dynamically added
  programs. External Blood script URLs are unsupported.

## Limits

- The evaluator uses Blood 0.0.26 with a small standard library. Programs
  have no direct access to the DOM, filesystem, network or JavaScript.
- Use trusted snippets. Input is limited to 64 KiB of UTF-8 without NUL
  bytes and compiler output to 256 KiB. The 12-second worker timeout excludes
  compiler loading. There is no explicit memory limit.
- Requires WebAssembly, Blob workers and DecompressionStream. A restrictive
  Content Security Policy may block the worker or Wasm compilation.

## Development

```sh
pnpm exec playwright install chromium
pnpm test
```

The tests build both distributions, check TypeScript and run in Chromium.
With Chrome installed, `PLAYWRIGHT_CHANNEL=chrome pnpm test` also works.
Run `pnpm build:site` to build the GitHub Pages demo in `dist/site/`.
See [maintenance notes](docs/maintenance.md) for the source layout,
compiler revision and release checks.

## License

Blood Script is [MIT licensed](LICENSE). The compiler has its own
[license and third-party notices](https://github.com/anomalyco/blood/blob/v0.0.26/THIRD-PARTY-NOTICES.md).
