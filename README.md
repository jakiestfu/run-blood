<div align="center">

<a href="https://jakiestfu.github.io/blood-script/"><img src="docs/assets/blood-script.svg" alt="Blood Script" width="360"></a>

**The easiest way to run Blood in the browser.**

[Playground](https://jakiestfu.github.io/blood-script/playground/) · [Website](https://jakiestfu.github.io/blood-script/) · [Get started](#get-started) · [Feature matrix](#feature-matrix) · [JavaScript API](#javascript-api) · [Examples](examples/) · [Download](https://jakiestfu.github.io/blood-script/blood.js)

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
Web Worker. Your code stays in the browser. [Blood](https://github.com/anomalyco/blood)
checks and runs your source. [Blood Web](https://github.com/anomalyco/blood-web)
encodes and renders interactive views. Blood Script connects them to script
tags, browser workers and the playground.

Try the [playground](https://jakiestfu.github.io/blood-script/playground/)
to edit a program, run tests, download a `.blood` file or copy a complete
HTML page. Use **Open file** or drop a `.blood` file onto the editor.
Local files open paused and stay in your browser. Files named like
`math_tests.blood` open in test mode. Press **Ctrl/⌘ + Enter** to run,
then **Stop** or **Esc** to cancel. Click a diagnostic marked **jump to
source** to select the offending code.

Shared links put the source and mode in the URL fragment.
Anyone with the link can read the
source. Shared programs open paused.

## Feature matrix

| Feature | Status | What works today |
| --- | --- | --- |
| [Standalone script](#get-started) | Supported | Load `blood.js` and run inline `text/blood` programs in a worker. |
| [Blood Web source](#blood-web) | Preview | Run and edit interactive `.blood` components using a subset of Blood Web v4. |
| [Blood Web Wasm](#blood-web) | Supported | Mount a trusted precompiled v4 island with the upstream browser runtime. |
| [Optional packages](#blood-web) | Partial | Only `blood-web` is available. Its JS module loads on the first mount. |
| [Output targets](#connect-to-a-page) | Supported | Set `data-output` to a CSS selector to choose where a result appears. |
| [Script events](#connect-to-a-page) | Supported | Receive results, test reports and errors on the script or a parent element. |
| [External files](#load-blood-files) | Supported | Use `src` for programs, libraries and tests. Cross-origin files require CORS. |
| [Multi-file programs](examples/files/) | Supported | Share declarations with later tags using `data-library`, or pass `libraries` from JavaScript. |
| [JavaScript API](#javascript-api) | Supported | `run()` returns text and `test()` returns individual verdicts and totals. Both support TypeScript. |
| [Cancellation](#cancel-a-run) | Supported | Stop a program or test suite with an `AbortSignal` or the playground Stop button. |
| [Playground](https://jakiestfu.github.io/blood-script/playground/) | Supported | Edit one file, run examples and tests, share a link and copy HTML. |
| [Local files](#get-started) | Supported | Open, drop and download a `.blood` file in the playground. |
| [Jump to source](#get-started) | Supported | Select the diagnostic range in the editor with a click or keyboard activation. |
| [Diagnostics](#runtime-behavior) | Partial | File, line, column and highlighted excerpts depend on the compiler supplying a range. |
| [Native tests](#run-tests) | Partial | Parameterless unit tests run in the entry file. Property and parameterized tests are unsupported. |
| [Standard library](#browser-standard-library) | Partial | Text, vectors, numbers, JSON encoding, calendar math, seeded randomness and captured output. |
| [npm distribution](#use-with-a-bundler) | Partial | A local tarball works with Vite. The package is unpublished. |
| [Direct browser access](#limits) | Unsupported | Blood runs in a worker. The host page handles the DOM, events and network requests. |

## Blood Web

Try the [official counter](https://jakiestfu.github.io/blood-script/playground/#example=counter)
or the [scorekeeper](https://jakiestfu.github.io/blood-script/playground/#example=score).
Change `+= 1i64` to `+= 5i64` in the counter, then click **+**.
The browser runs your edits locally. Each new run starts with fresh state.

Paste this into an HTML page to load the official example from source.

```html
<!doctype html>
<meta charset="utf-8">
<script defer src="https://jakiestfu.github.io/blood-script/blood.js"></script>
<body>
  <div id="app"></div>
  <script type="text/blood" data-package="blood-web" data-mount="#app"
          src="https://jakiestfu.github.io/blood-script/counter.blood"></script>
</body>
```

- **Source preview** accepts inline Blood or a `.blood` URL. Start with
  [score.blood](examples/web/score.blood). Define `Props` with defaults,
  `State`, `Msg` and `app()` using `web.App.from`. The worker retains state
  across clicks. The adapter supports `v.cls`, `v.cls_text` and `v.button`
  with a limited set of HTML tags. It skips the example's native derives
  and `bw_call` export, then renders through Blood Web's DOM runtime.
  Forms, subscriptions, network commands, hydration and arbitrary framework
  packages are outside this preview.
- **Compiled island** uses a `.wasm` URL instead. Try replacing
  `counter.blood` with `counter.wasm` above. This runs the real
  `bw_call` export on the main thread. Only load trusted, zero-import
  [Blood Web v4 modules](https://github.com/anomalyco/blood-web/tree/e0bcb2ca9cf91076653179434d17bd2b7ecc718e).
  The island name defaults to the filename stem. Override it with `data-name`.

Use a dedicated mount element. The script emits `blood:mount` with the
island handle in `event.detail` and `blood:error` on failure. Call
`unmount()` before removing the element to release the worker or Wasm
instance. Mounting again on the same element replaces the previous island.

```ts
import { mount } from "blood-script";

const root = document.querySelector<HTMLElement>("#app")!;
const response = await fetch("./score.blood");
const island = await mount(root, await response.text(), { filename: "score.blood" });
// Later, when leaving the page
island.unmount();
```

Pass a `URL` object as the second argument for compiled Wasm. For source,
pass text and optionally `libraries`. Both modes accept an `AbortSignal`
as `signal` to unmount, and `onError` handles subsequent preview errors.

## Connect to a page

Use `data-output` to write plain text into the first matching element.
Attach listeners before the runtime scans the page.

```html
<script defer src="https://jakiestfu.github.io/blood-script/blood.js"></script>
<body>
  <h1 id="answer" aria-live="polite"></h1>
  <script type="text/blood" id="demo" data-output="#answer">
    namespace hello
    pub fn main() -> str { "Hello from Blood!" }
  </script>
  <script>
    const demo = document.querySelector("#demo");
    demo.addEventListener("blood:result", event => console.log(event.detail));
    demo.addEventListener("blood:error", event => console.error(event.detail.message));
  </script>
</body>
```

Choose an existing text container whose contents can be replaced. Missing,
invalid or unsafe targets produce an error beside the script. Without
`data-output`, the runtime creates the usual output block.

Both events bubble from the script tag after rendering. A `blood:result`
event carries the result string or the entire test report in `event.detail`,
including failed assertions. A `blood:error` event carries the error for
loading, compilation or execution failures. Successful library tags are
silent. Direct JavaScript calls return promises without dispatching events.

## Load Blood files

Use `src` for an [external program](examples/files/). Add `data-library`
to share a file with all programs and tests that follow it.

```html
<script defer src="https://jakiestfu.github.io/blood-script/blood.js"></script>
<body>
  <script type="text/blood" data-library src="./math.blood"></script>
  <script type="text/blood" src="./main.blood"></script>
</body>
```

**math.blood**

```blood
namespace math
pub fn add(a: i64, b: i64) -> i64 { a + b }
```

**main.blood**

```blood
namespace app
pub fn main() -> i64 { math.add(20, 22) }
```

Serve the files over HTTP or HTTPS. Relative paths use the document's
base URL. Cross-origin sources need CORS permission. Files can extend
the same namespace or call public functions across namespaces. Each
entry runs in a fresh worker. Only declarations are shared.

## Run tests

After the library tag above, add a test tag inline or use
`<script type="text/blood" data-test src="./math_tests.blood"></script>`.

```html
<script type="text/blood" data-test>
  namespace checks
  test "addition" { assert math.add(20, 22) == 42 }
  test "zero" { assert math.add(0, 0) == 0 }
</script>
```

Blood's test runner executes parameterless unit tests in the entry file.
The report lists each verdict and totals for passed, failed and skipped
tests. A failed assertion lets the remaining tests run. Compiler errors
stop that suite. Property tests and parameterized tests are unsupported.

## Build for a public site

Build on Apple silicon (macOS 15+) or Linux (x64 or arm64) with Node 24,
pnpm 12.9.1 and tar.

```sh
pnpm install --frozen-lockfile
pnpm build
```

Upload **`dist/blood.js`** to your site or CDN and point the script tag
above to it. This single file (about 9.1 MiB) includes the compiler, standard
library and notices. It makes no additional compiler requests. For Blood Web,
also upload **`dist/blood-web.js`** alongside it (about 75 KiB). Serve both
as JavaScript and allow CORS for cross-origin module requests.

The build also generates the npm module and its TypeScript declarations.
The first build downloads about 360 MiB of verified archives from
[Blood](https://github.com/anomalyco/blood/tree/v0.0.28),
[Blood Web](https://github.com/anomalyco/blood-web/tree/e0bcb2ca9cf91076653179434d17bd2b7ecc718e)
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

Both `run` and `test` accept optional filenames and libraries. Pass the
source text for each file. The names identify files in diagnostics.

```ts
import { run, test } from "blood-script";

const libraries = {
  "math.blood": "namespace math\npub fn double(n: i64) -> i64 { n * 2 }"
};
const value = await run("namespace app\npub fn main() -> i64 { math.double(21) }", {
  filename: "main.blood", libraries
});
const report = await test('namespace checks\ntest "answer" { assert math.double(21) == 42 }', {
  filename: "checks.blood", libraries
});
console.log(value, report.passed, report.failed, report.skipped);
// report.tests contains { name, status, detail } for each test.
```

The npm package ships the optional Web module and a 6.8 MiB `compiler.wasm.gz` asset and
excludes the standalone bundle. Vite handles the asset automatically.
Other bundlers need support for `new URL("./compiler.wasm.gz", import.meta.url)`.
The first valid call loads the asset from your site. Calls share the
compiled module and can retry a failed load. Keep `dist/notices/` with
the compiler when distributing it separately.

### Cancel a run

Pass a signal to either `run` or `test`. Aborting stops that invocation
even while it waits for the shared compiler. Other callers can keep running.

```ts
import { run } from "blood-script";

const controller = new AbortController();
const source = "namespace app\npub fn main() -> i64 { 6 * 7 }";
const pending = run(source, { signal: controller.signal });
controller.abort();
try {
  await pending;
} catch (error) {
  if (error !== controller.signal.reason) throw error;
}
```

The promise rejects with the signal's reason, which defaults to an
`AbortError`. Use a fresh controller for the next run.

## Runtime behavior

- The standalone script and `blood-script/auto` install
  `run`, `test` and `mount` on `window.BloodInline` and scan the page
  once when the DOM is ready. Programs need a namespace and public `main`.
- Tags run in order. By default each result appears as plain text in a
  `<pre class="blood-output">` after its tag. Errors add the `blood-error`
  class. When the compiler provides a source range, the diagnostic includes
  the filename, line, column, highlighted source and caret. The optional
  `error.location` provides `filename`, one-based `line` and `column`, and
  UTF-16 offsets `start` and `end` for `setSelectionRange`. A failed program
  leaves later tags free to run. A failed library fetch blocks dependent tags.
- `run(source)` returns a `Promise<string>` and rejects on invalid input,
  compiler diagnostics or worker failure. Call it for dynamically added
  programs. `test(source)` resolves with a report even when assertions fail.

## Browser standard library

The evaluator includes a subset of Blood 0.0.28.

| Area | Examples |
| --- | --- |
| Text | Interpolation, `trim` (ASCII whitespace), `repeat`, `contains`, `matches_at`, `starts_with`, `ends_with`, `split`, `replace`, `std.text.join` |
| Collections | `Vec<T>` indexing, `len`, `push`, `get`, `set`, `pop`, `clear`, `truncate` |
| Numbers | Integer conversions, signed and floating-point `abs`, `std.f64.sqrt` and `std.f32.sqrt` |
| JSON | `std.json.encode` for strings, booleans, integers and vectors of supported types |
| Time | `std.time.is_leap`, `days_in_month`, `seconds`, `millis` |
| Random | `std.rand.seeded(42)` and `rng.next()` for reproducible sequences |
| Output | Captured `std.sys.Stdio.println` and `write_out` |

## Limits

- Interpreted programs have no direct access to the DOM, filesystem, network, system
  clock or JavaScript. The library omits JSON decoding and OS randomness.
- Use trusted snippets. Each run accepts up to 64 files of at most 64 KiB
  each, encoded as UTF-8 without NUL bytes. Combined input including framing
  and compiler output are each limited to 256 KiB. Each worker has a
  12-second timeout per evaluation after compiler loading and a 512 MiB Wasm
  memory ceiling. The Web preview adapter counts toward the input limits.
  These worker limits do not apply to precompiled islands.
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
[license and third-party notices](https://github.com/anomalyco/blood/blob/v0.0.28/THIRD-PARTY-NOTICES.md).
