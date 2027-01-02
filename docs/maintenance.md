# Maintaining Run Blood

[User guide](https://jakiestfu.github.io/run-blood/docs/) · [Feature checklist](../README.md#feature-matrix) · [Syntax highlighting](highlighting.md)

## Workspace

The root is private. [packages/run-blood](../packages/run-blood/) owns the
npm manifest, TypeScript runtime, Blood adapters and build scripts. The
[Vite plugin](../packages/vite/) consumes the Node build entry. The
[example](../examples/vite/) uses both packages through workspace links.
[packages/shiki](../packages/shiki/) is a private adapter used by the MDX
build and on-demand highlighter. It shares the HTML injection with [packages/vscode](../packages/vscode/).
The REPL worker, guide and VSIX use the same pinned Blood grammar.
The [site](../apps/site/) is a private workspace app. Browser tests and deployment tooling stay at the root.

Run commands from the workspace root. `pnpm --filter run-blood build` writes
to `packages/run-blood/dist/`. The root `pnpm build` also copies that output
to `dist/` for examples, tests and Pages. Both directories are ignored.

## Building the toolchain

Building the runtime from source requires Apple silicon (macOS 15+) or
Linux (x64 or arm64), Node 24, pnpm 12.31.0 and tar. The first build downloads
about 360 MiB of verified archives and can take several minutes. Consumers
can [self-host the files from npm](../apps/site/docs/guide.mdx#build-for-a-public-site).

See [architecture.md](../architecture.md) for the execution pipeline and ownership boundaries.

1. [engine.ts](../packages/run-blood/scripts/engine.ts) downloads and verifies the
   [pinned archives](../packages/run-blood/upstream.json). It extracts Blood,
   Blood Web and WASI SDK 35 in an isolated workspace outside the checkout.
2. [compiler.ts](../packages/run-blood/scripts/compiler.ts) builds the browser compiler,
   a sample WASI command and the official counter. Only the compiled counter example
   receives the JSON prop adapter. The upstream counter source remains unchanged.
3. The compiler processes the unmodified pinned standard library once during
   packaging. [The library adapter](../packages/run-blood/compiler/stdlib.blood)
   writes Blood’s prepared library to the `run-blood.std` custom section.
   `run-blood.web` contains Web and motion sources. Source collection stops at
   nested manifests and excludes tests. The loader requires `run-blood.prepared`
   before sending user code. Deploy matching loader and assets together.
4. [linker.ts](../packages/run-blood/scripts/linker.ts) bundles YoWASP and
   appends common WASI objects to `clang.gz`. Two different programs identify
   identical LLVM units at the same positions. Generated offsets, input hashes
   and object checksums travel in the loader. The archive grew by about 40 KiB.
   The C/C++ sysroot stays empty because Blood supplies its runtime and links
   with `-nostdlib`. Recheck this assumption on YoWASP upgrades.
5. [build.ts](../packages/run-blood/scripts/build.ts) builds the module entries
   and the standalone script. The standalone file embeds both toolchain downloads
   and notices. No generated binaries or JavaScript belong in Git.

Archives in `.cache/blood/` are named by checksum. The compiler and two example
modules share a cache key derived from the pins, adapter sources and build scripts.
Changes to these inputs trigger a fresh compiler build. The WASI host is also
a build input because it runs library preparation. `node scripts/packed.ts`
packs both npm packages, installs them in an isolated Vite app and
checks both precompiled output and on-demand compiler access.

## Blood Web integration

[web.ts](../packages/run-blood/scripts/web.ts) bundles the upstream renderer
and its optional host, network and motion features. Its element guard rejects
script tags in DOM creation calls. This check does not make untrusted UI safe.

Blood Web keeps its broadcast functions private. The build uses `patch`
with zero fuzz to apply [a proposed scoped API](../packages/run-blood/patches/blood-web-broadcasts.patch)
in memory. Cached source stays unchanged. To review it in a Blood Web checkout,
use `git apply --check <path-to-patch>`. When upstream exposes this API, use
its module directly and delete the patch and build hook. Verify ordinary
document broadcasts, scoped delivery, cleanup and remounts on each upgrade.

The [mount adapter](../packages/run-blood/src/blood-web.ts) passes browser-built
bytes through a temporary Blob URL. Both source and URL mounts use
`loadWasmInstance` and `mountIsland`. When updating Blood Web, check the
`bw_call` signature, memory exports, wire schema and lifecycle. Exercise
[the official counter and scorekeeper](../examples/web/) and the
[field example](../examples/web/field.blood).

## Updating Blood

- Update the source commit, release URLs, versions and verified archive
  digests together. Check the query and emission interfaces against upstream source
  and review the Wasm imports in [the shared host](../packages/run-blood/src/wasi.ts).
- Update the version and approximate sizes in the README. Preserve the
  upstream MIT license, Unicode license and third-party notices.
- Run `pnpm install --frozen-lockfile`, `pnpm test` and
  `pnpm --filter run-blood pack --pack-destination "$PWD/dist"`. Install the tarball in a clean app.
  Check that it contains both toolchain assets and no standalone bundle.
  The standalone example must load from a separate origin without a Wasm
  request.

## Homepage benchmarks

Run `pnpm build:site` and then `pnpm benchmark` with Playwright Chromium.
Use `pnpm benchmark --write` to refresh only the marked table in the README.
The Pages workflow records every run in its job summary.

[The benchmark](../scripts/benchmark.ts) opens three fresh Chromium contexts
per mode and serves the built files locally. It clicks **Run** twice, then
reloads and clicks again. With the example unchanged, the page fetches Wasm and
skips both compiler archives. The browser compilation run removes the
inline code’s indentation before each first click to exercise the edit
path with the original file contents. It must fetch both compiler archives
on the first run. A reload reuses the stored program.

Boot includes navigation, page load and the first Blood Web mount. Cold and warm starts measure
click to output on the first and second run. Reload measures navigation
through first output. Each run must return 42. The test checks the source
against `apps/site/inline.blood` and compares the Wasm bytes with the Node build.
These measurements exclude internet latency and paint time.

For a first visit over the network, save the README example as `index.html`
and open it in a fresh Chrome profile. Disable the HTTP cache and set
network throttling to 10 Mbps down, 8 Mbps up and 50 ms latency. In one
Chrome 159 run with run-blood 0.5.0 from UNPKG, both compiler downloads
finished by 37.2 s and the page displayed 42 at 40.8 s. This single check
measures navigation through output and is separate from the local medians.

## Compiler budgets

See the [standard-library snapshot trials](compiler-snapshots.md) for the
tradeoff between download size and time spent preparing Blood's library.

Run `pnpm build` and then `pnpm test:budgets` with Playwright Chromium
installed. [The benchmark](../scripts/budgets.ts) runs against local assets
in a fresh browser. The Pages job records the measurements in its summary.
Exceeding a limit fails the build before the package can publish.

| Measure | Local Chrome 159 | CI limit |
| --- | ---: | ---: |
| Loader module | 132.2 KiB | 144 KiB |
| Blood compiler with prepared std | 22.1 MiB | 23 MiB |
| Clang with common objects | 21.7 MiB | 23 MiB |
| First command | 3.76 s | 35 s |
| Exact cache hit | 0.1 ms | 250 ms |
| Restored after reload | 1.4 ms | 1 s |
| Edit after a 450 ms pause | 303 ms | 6 s |
| Edit after a 2 s pause | 276 ms | 6 s |
| Edit after a 4 s pause | 274 ms | 6 s |
| First scorekeeper build after commands | 12.25 s | 60 s |
| Edited scorekeeper after reload | 6.40 s | 35 s |
| First command compiler memory | 279.3 MiB | 384 MiB |
| Edit session compiler memory | 344.1 MiB | 512 MiB |
| Scorekeeper compiler memory | 390.2 MiB | 640 MiB |

| Build | Start to LLVM IR | IR to Wasm |
| --- | ---: | ---: |
| First command | 3.32 s | 0.44 s |
| First scorekeeper after commands | 4.60 s | 7.65 s |

The compiler download limit rose from 12 to 23 MiB for the prepared library.
The previous source-based build measured 6.18 s for the first command,
259 ms for the four-second edit and 11.56 s for the first scorekeeper.
The smaller command benefits most. Use ahead-of-time builds when the
program is known before deployment.

Timings cover `compile()` through executable bytes. The second table splits
that time at the Blood worker's reply. **Start to LLVM IR**
includes the cache lookup, compiler startup and Blood compilation. **IR to Wasm**
includes any remaining wait for LLVM, object reuse, compilation, linking and
saving the result. Downloads overlap, so these intervals measure elapsed time
and cannot isolate the CPU cost of each tool.

The first command includes loading and decompressing both assets.
The edit series starts after a second distinct command initializes the
reusable workers. The scorekeeper switches
targets and reuses the downloaded assets. The final edit changes the scorekeeper’s
starting value from 10 to 11 after reloading the page. It includes loading both
tools again. Limits allow for slower shared runners.

The edit pauses are outside the measured calls. The reload measurement
includes validation of the stored binary and excludes page load and execution.

Memory is the Blood compiler's Wasm linear memory at each reply. It excludes
Clang, JavaScript, guest instances and the rest of the browser. At 576 MiB
the coordinator retires the worker pair after linking, leaving 192 MiB between
the reuse threshold and the compiler's hard 768 MiB maximum. A guest command
keeps its 12-second timeout. Compiler and linker stages each count 60 seconds
of visible time to accommodate suspended background workers.

## Browser compatibility

`pnpm test` includes the Chromium checks. To exercise all five Playwright
profiles, install the browsers once and run the focused suite.

```sh
pnpm exec playwright install chromium firefox webkit
pnpm test:browsers
BLOOD_TEST_NO_JSPI=1 pnpm test:browsers
```

The second run disables WebAssembly JavaScript Promise Integration (JSPI)
on the test pages only, exercising full builds on all five profiles.

The [browser matrix](../test/browser-matrix.test.ts) loads the built module
loader and two source programs. It checks that programs return independent
results and counts workers to distinguish incremental and full builds.
The tests run on an isolated origin with Playwright routing the requests.

- **Hydration.** The [HTML fixture](../test/fixtures/browser.html) contains
  the output of Blood Web's `web.render_view<Msg>` using the pinned counter's
  `draw` function and `Props { start: 7i64 }`. Keep the server HTML and
  props in sync when updating the upstream counter. The test holds back
  Wasm until it has references to the original button and value. It checks
  that the same nodes handle a click or tap and display 8. A second mount
  checks that Blood Web replaces mismatched markup and unmounts cleanly.
- **Network and storage.** The browser compiles the [inbox](../test/fixtures/inbox.blood)
  with Blood Web's production dispatcher. A real fetch receives a controlled
  200 response, a 503 and a connection failure. The app reads an absent key,
  saves the successful body to local storage and recalls it after both errors.

### Results for Blood 0.0.30 and Blood Web 8c85c3e7

All five Playwright profiles passed with JSPI enabled and with it disabled.
The runs used installed Chrome via `PLAYWRIGHT_CHANNEL=chrome` for Chromium.

| Environment | Result |
| --- | --- |
| Chrome 159 and Firefox 162 | Source programs, hydration, network and local storage passed |
| Playwright WebKit 27.2 | Same checks passed |
| Pixel 7 and iPhone 15 Playwright profiles | Same checks passed using touch input on desktop engines |
| Safari 26.6.2 on macOS | Automatic local resolution, command output, hydration, clicks, fetch and storage passed |
| Mobile Safari 17.2 in the iPhone 15 simulator | Same foreground checks passed |

In the two Safari checks, the compiler reported about 279 MiB of Wasm linear
memory for the command with a local library and 338 MiB for the Blood Web
app. These figures exclude the linker, the browser and other allocations.
They cannot establish peak memory use on a phone.

WebKit and touch emulation do not establish physical-device performance.
Test hidden-tab behavior on Safari and both modes on physical phones
before claiming coverage for those devices.

## Upstream compatibility

The [compatibility workflow](../.github/workflows/compat.yml) runs daily at
07:17 UTC. Select **Run workflow** in [GitHub Actions](https://github.com/jakiestfu/run-blood/actions/workflows/compat.yml)
to force a check. Scheduled runs skip a successful comparison while the
checkout, upstream revisions and checksums stay unchanged.

[The resolver](../scripts/compat.ts) reads Blood's latest stable GitHub
release and its platform archive digests. Blood Web has an independent
history. We follow its default branch until stable `vX.Y.Z` tags exist,
then use the first stable tag returned by GitHub. The `toolchain` entry
in its `workspace.blood` identifies the intended Blood compiler. Run
`node scripts/compat.ts` locally with an authenticated GitHub CLI to see
the exact matrix and SHA-256 checksums without changing any files.

Each distinct pair gets a clean runner. The baseline uses
[the production pins](../packages/run-blood/upstream.json). When both
versions change, two diagnostic jobs try one change at a time. Their
failures help identify coupling and do not block a passing combined update.
Each job builds the site, runs the browser suite and installs both packed
tarballs in an isolated Vite example. Check the run summary for exact
revisions, the declared compiler, digests and failed steps.

A passing baseline and candidate with a matching toolchain produce the
`tested-upstream-update` artifact. Review `upstream.patch`, apply it with
`git apply upstream.patch` on the tested commit and refresh the [coverage report](stdlib.md)
and documentation links before merging. Update the Blood version and Blood Web
commit in the [README badges](../README.md), including their links. The REPL
reads its version from the pins. The workflow leaves production
pins, Pages and npm untouched.

## Standard library coverage

`pnpm coverage:stdlib` compares the [examples](../test/stdlib.ts) with the
pinned native compiler. Install Playwright Chromium first, as for `pnpm test`.
The [runner](../scripts/stdlib.ts) compares native command output and exit
status with `run` in Chromium, including a failing command that writes to stderr.
It then builds one identical program three ways for the library comparison.
The native binary runs locally. Chromium runs CLI-built Wasm through
`runWasm` and browser-compiled source through `run`. A compilation failure
fails the suite before the table is generated. Each example returns
a string to preserve whitespace and full-width integers.

Both Pages and the upstream compatibility workflow run this check as part of
`pnpm test`. Results go to `dist/stdlib.md` and the Actions job summary.
Both browser modes must match every native result. A missing declaration,
runtime error or differing value fails the job. The report lists examples
by input. Coverage is measured only over those examples.

To expand coverage, add an example to `test/stdlib.ts` and rerun the comparison.
Run `pnpm coverage:stdlib --update` to refresh the [checked-in table](stdlib.md)
after a passing run.

## Distribution

The hosted loader reuses the npm entry points. `auto.js` imports `index.js`
and scans the page. The compiler URL resolves against `index.js`, and
`blood-web.js` and `highlight.js` are dynamic imports. Keep the four
JavaScript files, `compiler.wasm.gz`, `clang.gz` and `notices/` together. The classic `blood.js` bundle embeds both
toolchain assets. Never include both loaders on the same page.

### npm setup

The npm packages are `run-blood` and `vite-plugin-run-blood`. The GitHub project is `jakiestfu/run-blood`.

The [Publish to npm workflow](../.github/workflows/publish.yml) uses
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers/).
Check the trust relationship with `npm trust list run-blood`. To set it up if missing,
use the [npm CLI](https://docs.npmjs.com/cli/v11/commands/npm-trust/).

```sh
npm trust github run-blood --repo jakiestfu/run-blood --file publish.yml --allow-publish
npm trust github vite-plugin-run-blood --repo jakiestfu/run-blood --file publish.yml --allow-publish
```

Never put an npm token in Git. The workflow requests a short-lived identity
from GitHub Actions. Keep the workflow filename and repository in sync with
the trusted publisher on npm.

The optional peer dependency keeps Vite out of runtime-only installs.
The `run-blood/vite` entry re-exports the plugin. Both packages use compatible
peer ranges. pnpm reports a workspace cycle because the plugin also imports
`run-blood/build`. The root build compiles the runtime first.

### Stable releases

Bump the version of each changed package in [the runtime](../packages/run-blood/package.json)
or [the plugin](../packages/vite/package.json) and push to `main`. When changing
minor versions during 0.x, update both together to keep peer ranges compatible.
Update the guide, package READMEs and [changelog](../CHANGELOG.md) before release.

1. The [build workflow](../.github/workflows/pages.yml) tests the
   runtime and both packed packages. It uploads `npm-packages` containing
   `run-blood.tgz` and `vite-plugin-run-blood.tgz` from the isolated Vite test.
2. After a successful push build on the current `main` commit, [Publish to
   npm](../.github/workflows/publish.yml) checks each package independently.
   Existing versions, prereleases and versions older than npm's `latest` are
   skipped. Registry errors fail the job.
3. For a new stable version, the publisher downloads the archive from that
   build, checks the package name, repository and version, publishes with
   provenance and verifies npm's integrity value against the archive.
   To retry after a transient failure, rerun the publisher on the same commit.

npm is the release history for both packages. Publishing requires a successful
push build. Pull requests and manual site builds cannot publish. No GitHub
Release or tag is needed.

The [VS Code extension](../packages/vscode/) has its own manifest. Package it
separately with `pnpm build:vscode`.

## GitHub Pages

`pnpm build:site` builds the runtime and runs [Vite](../apps/site/vite.config.ts)
for the homepage, [REPL](../apps/site/repl/) and [MDX guide](../apps/site/docs/guide.mdx).
Run `pnpm --filter @run-blood/site preview` to serve `dist/site/` locally.
For development, run `pnpm --filter @run-blood/site dev` after `pnpm build`.
The Vite plugin leaves the page components as Blood source in development.
In production it precompiles each page’s Blood Web component and keeps
browser compilation available for the interactive examples and editor.
The [site architecture](../architecture.md#how-the-site-uses-both-paths) lists the components and their hosts.


[apps/site/guide.ts](../apps/site/guide.ts) evaluates the repository's trusted MDX at build
time with Preact and emits static HTML. Keep each `<Demo />` directly after
the HTML block it runs. The browser uses run-blood to execute those examples.
Only trusted project files should be evaluated as MDX. Copied HTML points at the
latest npm loader on UNPKG. Pages serves only the current build. Use a pinned npm
version for stable CDN URLs.

The same headings feed the table of contents and [docs search](../apps/site/components/search.blood).
The build adds inline code terms to each section. [search.ts](../apps/site/components/search.ts)
imports the Blood Web component directly, mounts it when the dialog becomes
visible and passes the index as props. The compiler supplies the JSON adapter.
Keep section titles plain text so both lists pick them up.

The Tailwind Vite plugin scans the REPL HTML and `editor.blood` for classes. The landing page has its own stylesheet.
Neither Tailwind nor the site's CSS ships in the runtime package.

The REPL handles `?embed` and the full editor in the same entry point.
Keep example IDs stable. Only built-in examples run automatically. A
`source` fragment takes priority over `github` and `example`, even in an iframe.
Each file is a repeated `file` and `source` pair with the entry first.
The `tab` parameter is the zero-based index of the active editor. Test
links containing Unicode or HTML delimiters and reject mismatched file counts.

The layout, mark, ink filters and typefaces come from the pinned
[Blood website source](https://github.com/anomalyco/blood/tree/v0.0.30/site).
The site build copies Anomaly's MIT notice and the OpenMono and Anton
font licenses alongside the page. Keep those files with the site.

Changes confined to `apps/site/` use the [site workflow](../.github/workflows/site.yml).
It calls the same Pages build with `site_only`. `pnpm test:site` builds the
distributions, type-checks the workspace and runs [the site tests](../test/site.test.ts).
Mixed changes use the full build, including runtime tests, benchmarks and package
verification. Only that workflow produces npm archives. Pull requests run checks
without deploying. Pushes to `main` deploy `dist/site/`. See the
[workflow runs](https://github.com/jakiestfu/run-blood/actions/workflows/pages.yml).
Capture the README hero at 840 × 750 CSS pixels and 2× resolution after
the fonts load. Choose **Blood Web**, open `score.blood` at `draw`,
press **Run** and click **+5**.

The homepage and REPL share file tabs, an editor, an output panel and a
runner. Each editor owns its syntax worker. **Run** loads precompiled
Wasm for unchanged programs and Blood Web examples. File tabs preserve
the running output. Editing switches to browser compilation until the
original code is restored. Keep `main.blood` and `score.blood` at the site
root for the unchanged examples and copied HTML. After an edit the HTML
references the local filename so the two copied files work together.
