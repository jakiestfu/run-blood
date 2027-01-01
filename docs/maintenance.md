# Maintaining Run Blood

[User guide](https://jakiestfu.github.io/run-blood/docs/) · [Feature checklist](../README.md#feature-matrix) · [Syntax highlighting](highlighting.md)

## Workspace

The root is private. [packages/run-blood](../packages/run-blood/) owns the
npm manifest, TypeScript runtime, Blood adapters and build scripts. The
[Vite example](../examples/vite/) consumes it through pnpm's workspace link.
[packages/shiki](../packages/shiki/) is a private adapter used by the MDX
build and on-demand highlighter. It shares the HTML injection with [packages/vscode](../packages/vscode/).
The REPL worker, guide and VSIX use the same pinned Blood grammar.
The [site](../site/), browser tests and deployment tooling stay at the root.

Run commands from the workspace root. `pnpm --filter run-blood build` writes
to `packages/run-blood/dist/`. The root `pnpm build` also copies that output
to `dist/` for examples, tests and Pages. Both directories are ignored.

## Building the toolchain

See [architecture.md](../architecture.md) for the execution pipeline and ownership boundaries.

1. [engine.ts](../packages/run-blood/scripts/engine.ts) downloads and verifies the
   [pinned archives](../packages/run-blood/upstream.json). It extracts Blood,
   Blood Web and WASI SDK 35 in an isolated workspace outside the checkout.
2. [compiler.ts](../packages/run-blood/scripts/compiler.ts) builds the browser compiler,
   a sample WASI command and the official counter. Only the compiled counter example
   receives the JSON prop adapter. The upstream counter source remains unchanged.
3. The build stores library files in custom sections of the compiler module.
   `run-blood.std` carries the standard library and the legacy `Stdio.println`
   convenience method. `run-blood.web` carries Web and motion. Each source package
   stops at nested manifests and excludes tests. Preserve both sections and the
   `run-blood.check` and `run-blood.incremental` protocol markers when repackaging the module.
4. [linker.ts](../packages/run-blood/scripts/linker.ts) bundles the pinned YoWASP
   JavaScript launcher in a worker and packages its binary resources into
   `clang.gz`. The build generates the byte offsets used by the worker.
   Deploy matching copies of the loader and its assets together.
5. [build.ts](../packages/run-blood/scripts/build.ts) builds the module entries
   and the standalone script. The standalone file embeds both toolchain downloads
   and notices. No generated binaries or JavaScript belong in Git.

Archives in `.cache/blood/` are named by checksum. The compiler and two example
modules share a cache key derived from the pins, adapter sources and build scripts.
Changes to these inputs trigger a fresh compiler build.

## Blood Web integration

[web.ts](../packages/run-blood/scripts/web.ts) bundles the upstream renderer
and its optional host, network and motion features. Its element guard rejects
script tags in DOM creation calls. This check does not make untrusted UI safe.

The [mount adapter](../packages/run-blood/src/blood-web.ts) passes browser-built
bytes through a temporary Blob URL. Both source and URL mounts use
`loadWasmInstance` and `mountIsland`. When updating Blood Web, check the
`bw_call` signature, memory exports, wire schema and lifecycle. Exercise
[the official counter and scorekeeper](../examples/web/) and the
[field example](../examples/web/field.blood).

## Updating Blood

- Update the source commit, release URLs, versions and verified archive
  digests together. Check the query and emission interfaces against upstream source
  and review the Wasm imports in `src/wasi.worker.ts`.
- Update the version and approximate sizes in the README. Preserve the
  upstream MIT license, Unicode license and third-party notices.
- Run `pnpm install --frozen-lockfile`, `pnpm test` and
  `pnpm --filter run-blood pack --pack-destination "$PWD/dist"`. Install the tarball in a clean app.
  Check that it contains both toolchain assets and no standalone bundle.
  The standalone example must load from a separate origin without a Wasm
  request.

## Compiler budgets

Run `pnpm build` and then `pnpm test:budgets` with Playwright Chromium
installed. [The benchmark](../scripts/budgets.ts) runs against local assets
in a fresh browser. The Pages job records the measurements in its summary.
Exceeding a limit fails the build before the package can publish.

| Measure | Local Chrome 159 | CI limit |
| --- | ---: | ---: |
| Loader module | 125.8 KiB | 144 KiB |
| Blood compiler download | 10.9 MiB | 12 MiB |
| Clang download | 25.8 MiB | 28 MiB |
| First command | 6.58 s | 35 s |
| Exact cache hit | 0.2 ms | 250 ms |
| Median of three edits | 0.60 s | 6 s |
| First scorekeeper build after commands | 11.48 s | 60 s |
| First command compiler memory | 312 MiB | 384 MiB |
| Edit session compiler memory | 438 MiB | 512 MiB |
| Scorekeeper compiler memory | 481 MiB | 640 MiB |

Timings cover `compile()` through executable bytes. The first command includes
loading and decompressing both assets. The edit series starts after a second
distinct command initializes the reusable workers. The scorekeeper switches
targets and reuses the downloaded assets. Limits allow for slower shared runners.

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

### Results for Blood 0.0.29 and Blood Web 6584f92c

All five Playwright profiles passed with JSPI enabled and with it disabled.
The runs used installed Chrome via `PLAYWRIGHT_CHANNEL=chrome` for Chromium.

| Environment | Result |
| --- | --- |
| Chrome 159 and Firefox 162 | Source programs, hydration, network and local storage passed |
| Playwright WebKit 27.2 | Same checks passed |
| Pixel 7 and iPhone 15 Playwright profiles | Same checks passed using touch input on desktop engines |
| Mobile Safari 17.2 on an iPhone 15 simulator | Full builds without JSPI returned 42 and 48. Hydration, fetch, HTTP 503 and storage recovery passed |
| Desktop Safari 26.6.2 | Precompiled commands, hydration, fetch, HTTP 503 and storage recovery passed. The earlier loader timed out in a hidden tab. Version 0.3.0 pauses build deadlines while hidden |

A separate system WebKit test held the first compiler request for 65 seconds
in a hidden view with background scheduling enabled. The patched worker
returned successfully after the old deadline. A browser that suspends work
can still require the user to bring the tab forward.

The Safari runs used a local HTTP server outside Playwright. The simulator
and touch profiles do not establish physical-device performance. Retest a
visible desktop Safari tab and physical phones before claiming that coverage.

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
Each job builds the site, runs the browser suite and installs a packed
tarball in an isolated Vite example. Check the run summary for exact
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

The npm package is `run-blood`. The GitHub project is `jakiestfu/run-blood`.
Keep the original 0.1.0 GitHub archive intact for the versioned loader.
The repository rename moved the Pages base URL to
`https://jakiestfu.github.io/run-blood/`. Update existing embeds to use
that base and replace the old editor path with `repl/`, keeping the URL
query and fragment.

The [Publish to npm workflow](../.github/workflows/publish.yml) uses
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers/).
The first publication is made by an authenticated maintainer. Check the
trust relationship with `npm trust list run-blood`. To set it up if missing,
use the [npm CLI](https://docs.npmjs.com/cli/v11/commands/npm-trust/).

```sh
npm trust github run-blood --repo jakiestfu/run-blood --file publish.yml --allow-publish
```

Never put an npm token in Git. The workflow requests a short-lived identity
from GitHub Actions. Keep the workflow filename and repository in sync with
the trusted publisher on npm.

### Stable releases

Bump `version` in [packages/run-blood/package.json](../packages/run-blood/package.json)
and push to `main` to release. Update version-specific notes in the
[guide](../site/docs/guide.mdx), [GitHub README](../README.md) and
[npm README](../packages/run-blood/README.md) in the same commit.

1. [Build and deploy Run Blood](../.github/workflows/pages.yml) tests the
   runtime and uploads `npm-package` containing `package.tgz`.
2. After a successful push build on the current `main` commit, [Publish to
   npm](../.github/workflows/publish.yml) checks that commit's package version.
   Existing versions, prereleases and versions older than npm's `latest` are
   skipped. Registry errors fail the job.
3. For a new stable version, the publisher downloads the archive from that
   build, checks the package name, repository and version, publishes with
   provenance and verifies npm's integrity value against the archive.
   To retry after a transient failure, rerun the publisher on the same commit.

### GitHub releases and versioned loaders

A GitHub release is optional for npm. To add a versioned Pages loader and a
VSIX download, use the exact archive from the successful push build. Set
`BUILD_ID` to its Actions run ID and check out the same commit. Update the
[VS Code manifest](../packages/vscode/package.json) alongside the runtime
if shipping both together.

```sh
version=$(node -p 'require("./packages/run-blood/package.json").version')
mkdir -p dist
gh run download "$BUILD_ID" --name npm-package --dir dist
archive="dist/run-blood-$version.tgz"
mv dist/package.tgz "$archive"
pnpm build:vscode
gh release create "v$version" "$archive" "dist/run-blood-html-$version.vsix" --target "$(git rev-parse HEAD)" --generate-notes
gh workflow run pages.yml --ref main
```

The stable release trigger verifies the archive against npm or publishes
it if missing. Drafts and prereleases are excluded. For a manual check,
select **Publish to npm** in Actions, run from `main`, enter a stable
release tag and leave **dry_run** enabled.

## GitHub Pages

`pnpm build:site` assembles the homepage, [REPL](../site/repl/) and
[MDX guide](../site/docs/guide.mdx) in `dist/site/`. All three use the lightweight loader.
[scripts/docs.ts](../scripts/docs.ts) evaluates the repository's trusted MDX at build
time with Preact and emits static HTML. Keep each `<Demo />` directly after
the HTML block it runs. The browser uses Run Blood to execute those examples.
Only trusted project files should be evaluated as MDX. Copied HTML points at the
public loader. The root assets track main. During deployment the workflow
also unpacks stable GitHub release tarballs into versioned directories
such as `/run-blood/v0.1.0/`. Never replace a published release asset.

Tailwind scans only the REPL HTML and compiles the REPL
stylesheet during `pnpm build:site`. The landing page has its own stylesheet.
Neither Tailwind nor the site's CSS ships in the runtime package.

The REPL handles `?embed` and the full editor in the same entry point.
Keep example IDs stable. Only built-in examples run automatically. A
`source` fragment takes priority over `github` and `example`, even in an iframe.
Each file is a repeated `file` and `source` pair with the entry first.
The `tab` parameter is the zero-based index of the active editor. Test
old links without a filename and links containing Unicode or HTML delimiters.

The layout, mark, ink filters and typefaces come from the pinned
[Blood website source](https://github.com/anomalyco/blood/tree/v0.0.29/site).
The site build copies Anomaly's MIT notice and the OpenMono and Anton
font licenses alongside the page. Keep those files with the site.

The Pages workflow builds and tests the runtime on pushes to main, archives
the runtime and deploys only the site directory. See the
[workflow runs](https://github.com/jakiestfu/run-blood/actions/workflows/pages.yml).
The README hero is a screenshot of the built page at 840 × 690 CSS
pixels, captured at 2× after the fonts and live example have loaded.
