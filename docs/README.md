# Blood Script guide

[Overview and feature matrix](../README.md) · [Playground](https://jakiestfu.github.io/blood-script/playground/) · [Maintenance](maintenance.md)

- [Quick start](#quick-start) · [Playground and embeds](#playground-and-embeds)
- [External files](#load-blood-files) · [Unit tests](#run-tests) · [Output and events](#connect-to-a-page)
- [Blood Web](#blood-web) · [npm and Vite](#use-with-a-bundler) · [JavaScript API](#javascript-api) · [Cancellation](#cancel-a-run)
- [Hosting](#build-for-a-public-site) · [Runtime behavior](#runtime-behavior) · [Standard library](#browser-standard-library) · [Limits](#limits)

## Quick start

Save this as an HTML file. Open it with an internet connection and look for
`Hello from Blood!` below the script. The versioned module URL keeps the
loader, worker and evaluator on the same release.

```html
<!doctype html>
<meta charset="utf-8">
<title>Blood Script</title>
<script type="module" src="https://jakiestfu.github.io/blood-script/v0.1.0/auto.js"></script>
<body>
  <script type="text/blood">
    namespace hello
    pub fn main() -> str { "Hello from Blood!" }
  </script>
</body>
```

The module loader (`auto.js` and `index.js`, about 10 KiB combined) loads
the compressed evaluator on the first source run, test or Web preview.
A page with only compiled islands skips the evaluator entirely. The
[unversioned loader](https://jakiestfu.github.io/blood-script/auto.js)
tracks the latest Pages deployment. For a single script with the compiler
built in, use [the standalone bundle](#build-for-a-public-site).

## Playground and embeds

Try the [playground](https://jakiestfu.github.io/blood-script/playground/)
to edit a program, run tests, download a `.blood` file or copy a complete
HTML page. Use **Open file** or drop a `.blood` file onto the editor.
Local files open paused and stay in your browser. Files named like
`math_tests.blood` open in test mode. Press **Ctrl/⌘ + Enter** to run,
then **Stop** or **Esc** to cancel. Click a diagnostic marked **jump to
source** to select the offending code.

The editor and output fill the screen. Drag the divider or focus it and use
the arrow keys to resize the panes. Double-click the divider to reset it.
On narrow screens the output moves below the editor.

**Share link** copies a URL and updates the address bar. Unchanged
examples have short links such as [the counter](https://jakiestfu.github.io/blood-script/playground/#example=counter)
and [unit tests](https://jakiestfu.github.io/blood-script/playground/#example=tests).
Edits are snapshots. The URL fragment contains the mode (`run`, `test` or
`web`), filename and source. It omits output and running state. Click
Share again after editing to get a fresh snapshot.

The browser keeps the fragment out of the HTTP request. Anyone with the URL
can read it, including the filename. Keep secrets out of shared links and
embeds. Some chat apps truncate long links. Use **Download .blood** for
larger examples.

**Embed** copies an editable iframe for a blog post or documentation page.
The iframe loads the same playground in a compact layout. **Open playground**
carries the current edits into a full tab. **Copy HTML** instead generates
a page that runs the program without an editor.

```html
<iframe title="Blood Script playground" loading="lazy"
  style="width:100%;height:480px;border:0"
  src="https://jakiestfu.github.io/blood-script/playground/?embed#example=counter"></iframe>
```

Built-in examples run on load. Custom links and embeds start paused so the
reader can review the code before pressing **Run**. Enable **Live** to rerun
on edits. You can also generate a link directly from a code block.

```js
const link = new URL("https://jakiestfu.github.io/blood-script/playground/");
link.hash = new URLSearchParams({
  mode: "run", file: "demo.blood",
  source: "namespace demo\npub fn main() -> i64 { 6 * 7 }"
}).toString();
console.log(link.href);
```

## Load Blood files

Use `src` for an [external program](../examples/files/). Add `data-library`
to share a file with all programs and tests that follow it.

```html
<script type="module" src="https://jakiestfu.github.io/blood-script/v0.1.0/auto.js"></script>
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

## Connect to a page

Use `data-output` to write plain text into the first matching element.
Attach listeners before the runtime scans the page.

```html
<script type="module" src="https://jakiestfu.github.io/blood-script/v0.1.0/auto.js"></script>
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

## Blood Web

Try the [official counter](https://jakiestfu.github.io/blood-script/playground/#example=counter)
or the [scorekeeper](https://jakiestfu.github.io/blood-script/playground/#example=score).
Change `+= 1i64` to `+= 5i64` in the counter, then click **+**.
The browser runs your edits locally. Each new run starts with fresh state.

Paste this into an HTML page to load the official example from source.

```html
<!doctype html>
<meta charset="utf-8">
<script type="module" src="https://jakiestfu.github.io/blood-script/v0.1.0/auto.js"></script>
<body>
  <div id="app"></div>
  <script type="text/blood" data-package="blood-web" data-mount="#app"
          src="https://jakiestfu.github.io/blood-script/counter.blood"></script>
</body>
```

- **Source preview** accepts inline Blood or a `.blood` URL. Start with
  [score.blood](../examples/web/score.blood). Define `Props` with defaults,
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
import { mount } from "run-blood";

const root = document.querySelector<HTMLElement>("#app")!;
const response = await fetch("./score.blood");
const island = await mount(root, await response.text(), { filename: "score.blood" });
// Later, when leaving the page
island.unmount();
```

Pass a `URL` object as the second argument for compiled Wasm. For source,
pass text and optionally `libraries`. Both modes accept an `AbortSignal`
as `signal` to unmount, and `onError` handles subsequent preview errors.

## Use with a bundler

Blood Script's package name is `run-blood`. While registry publication is
pending, install the tested package from a local checkout. After following
[the build instructions](#build-for-a-public-site), run this in the repository.

```sh
pnpm pack --pack-destination dist
```

Then install the archive in your application.

```sh
npm install /path/to/blood-script/dist/run-blood-0.1.1.tgz
```

If you installed the original GitHub 0.1.0 tarball, replace the
`blood-script` dependency and imports with `run-blood`. The browser global
remains `window.BloodInline`. Existing script tags and shared links still work.

Run `pnpm dev` to try the [Vite example](../examples/vite) in this repository.
For the same inline tag behavior as the standalone script, add this import
to your browser entry point.

```ts
import "run-blood/auto";
```

### JavaScript API

For a button or editor, import the programmatic API. This entry leaves
the DOM and globals alone.

```ts
import { run } from "run-blood";

const result = await run(`
  namespace math
  pub fn main() -> i64 { 6 * 7 }
`);
console.log(result); // "42"
```

Both `run` and `test` accept optional filenames and libraries. Pass the
source text for each file. The names identify files in diagnostics.

```ts
import { run, test } from "run-blood";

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
import { run } from "run-blood";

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

## Build for a public site

Build on Apple silicon (macOS 15+) or Linux (x64 or arm64) with Node 24,
pnpm 12.9.1 and tar.

```sh
pnpm install --frozen-lockfile
pnpm build
```

For the **lightweight loader**, serve `auto.js`, `index.js`,
`compiler.wasm.gz`, `blood-web.js` and `notices/` together from `dist/`.
Use `<script type="module" src="./auto.js"></script>`. Keep the filenames
intact. Serve modules with a JavaScript MIME type and permit cross-origin
requests when hosting assets on a different origin.

For **standalone use**, upload `dist/blood.js` and use
`<script defer src="./blood.js"></script>`. This single file (about 9.1 MiB) includes the compiler, standard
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

## Runtime behavior

- The module loader, standalone script and `run-blood/auto` install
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
See [maintenance notes](maintenance.md) for the source layout,
compiler revision and release checks.
