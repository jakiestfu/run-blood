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

## Building the evaluator

`pnpm build` generates both the standalone browser script and the npm module.
The first build needs network access, a few GiB of scratch space and a
supported build host. The resulting Wasm is independent of that host.

1. [scripts/engine.ts](../packages/run-blood/scripts/engine.ts) reads the [pins](../packages/run-blood/upstream.json) for Blood
   [0.0.29](https://github.com/anomalyco/blood/tree/e81cbcb1b714fe58b5f7105029795fb684385674)
   and Blood Web. It also pins WASI SDK 35 and verifies the SHA-256 of each downloaded archive before
   extracting it. The native compiler and SDK run in a temporary workspace
   outside the checkout. No global Blood installation is required.
2. [scripts/compiler.ts](../packages/run-blood/scripts/compiler.ts) exposes the upstream compiler's
   in-memory workspace, linker and diagnostic helpers in that workspace.
   These are internal APIs normally compiled only for Blood's own tests.
   It selects modules from Blood's `std` sources, including text, collections
   and JSON. Blood provides the VM runtime fixture. Run Blood supplies the
   [captured console](../packages/run-blood/compiler/console.blood).
   Check the declaration boundaries, excluded dependencies and derive
   attributes in `vmSource` when the pinned sources change.
3. [compiler/main.blood](../packages/run-blood/compiler/main.blood) reads a NUL-separated mode,
   entry file and optional libraries. [compiler/workspace.blood](../packages/run-blood/compiler/workspace.blood)
   places all user files in the same unprivileged package, then checks and
   links the requested program or test roots. Check mode selects the Access
   phase for each user definition and returns before linking. Its successful
   payload is a JSON array of diagnostics, empty for a clean workspace.
   Import errors stop the pipeline before type checking. The build marks
   this protocol with a `run-blood.check` Wasm custom section. Preserve it
   when optimizing or repackaging the compiler. The loader rejects checks
   against older evaluators before starting a worker. Programs using Stdio run with
   an in-memory provider. The evaluator allows two million steps per program.
   Tests use Blood's `resolve_selected_test` and `observe_selected_vm`
   with the upstream VM case policy. The worker forwards a successful `+` payload (text or a JSON array
   of alternating test names and verdicts) or an error. [src/runtime.ts](../packages/run-blood/src/runtime.ts)
   maps `@` diagnostics from file indices and UTF-8 byte spans to named source
   excerpts. Errors without spans use `!`. `runWasm` reuses this worker's
   WASI standard streams for a supplied command and skips evaluator framing.
4. [scripts/build.ts](../packages/run-blood/scripts/build.ts) bundles the TypeScript worker and
   browser entries. It embeds the verified upstream notices and compressed
   evaluator in `dist/blood.js`. The npm tarball uses the separate asset and
   notices instead. No compiler or generated JavaScript belongs in Git.

Archives in `.cache/blood/` are named by checksum. The compiled engine is
keyed by the build scripts and adapter sources. An input change recompiles
the engine. Moving the cache aside forces a fresh download and rebuild.

## Blood Web integration

[scripts/engine.ts](../packages/run-blood/scripts/engine.ts) verifies and extracts the pinned
[Blood Web revision](https://github.com/anomalyco/blood-web/tree/6584f92cfdea503d8c436a8d6c6c21040738aab4)
into the ignored cache. A single offline workspace builds the evaluator
and the upstream counter against the same Blood standard library, motion
package and Web sources. The build also compiles the
[JSON command](../examples/wasm/) for WASI. The three Wasm files are
cached together. Only the site includes the two sample binaries.
The compiler adds `std.Json` and the [prop adapter](../packages/run-blood/compiler/props.blood)
to a temporary copy of the counter. The editable source stays upstream. [scripts/web.ts](../packages/run-blood/scripts/web.ts)
bundles the upstream browser core, its license, selected View methods and
our preview adapter in the optional `blood-web.js` module.

- Compiled islands go through Blood Web's `loadWasmInstance` and
  `mountIsland`. They execute on the page and must be trusted.
- For source previews, [the adapter](../packages/run-blood/src/blood-web.ts) omits recognized
  native derive attributes and the `bw_call` wrapper, then appends
  [the step function](../packages/run-blood/compiler/step.blood). It calls the app's own
  initialization, event and draw functions. [ViewCore](../packages/run-blood/compiler/preview.blood)
  records a limited list of view operations. [The evaluator](../packages/run-blood/compiler/evaluate.blood)
  checks elements and attributes before passing them to Blood Web's
  `web.OpBuffer` encoder. The browser core applies the resulting patch
  and delegates events. An update redraws the whole preview and restores
  button focus by key.
- Each source island keeps a worker and Wasm instance. The first frame
  returns a decimal `std.hot` handle and a hex-encoded patch separated by a colon.
  The worker retains the handle as a string to preserve all 64 bits.
  Later clicks call the exported `main` with an event input, reusing the
  linked program, heap and previous state. Unmount terminates the worker.

When updating Blood Web, verify the workspace toolchain, archive checksum,
View and ButtonOptions signatures, OpBuffer calls and event envelope. Test
both islands in [the example](../examples/web/) and change the increment
in the REPL to check that edits execute locally.

## Updating Blood

- Update the source commit, release URLs, versions and verified archive
  digests together. Check the helper selections against upstream source
  and review the Wasm imports in `src/evaluator.worker.ts`.
- Update the version and approximate sizes in the README. Preserve the
  upstream MIT license, Unicode license and third-party notices.
- Run `pnpm install --frozen-lockfile`, `pnpm test` and
  `pnpm --filter run-blood pack --pack-destination "$PWD/dist"`. Install the tarball in a clean app.
  Check that it contains one compressed evaluator and no standalone bundle.
  The standalone example must load from a separate origin without a Wasm
  request.
- For command integration checks, build a copy of the upstream counter
  with `web.host.dispatch`. Send `Cmds.storage_set` and `Cmds.fetch` on
  increment and schedule a reset through `App.listen` and `Subs.after`.
  Mount it with `features: ["host", "net"]`, intercept the fetch in
  Playwright and verify the storage value and delayed reset. The bundled
  counter uses `dispatch_bare` and only exercises the simpler DOM path.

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
The [runner](../scripts/stdlib.ts) builds one program twice against Blood's
unmodified `std`. It runs the native binary locally and the WASI command
through `runWasm` in Chromium. It also evaluates each body separately through
`run` so one missing symbol cannot hide other results. Each example returns
a string to preserve whitespace and full-width integers.

Both Pages and the upstream compatibility workflow run this check as part of
`pnpm test`. Results go to `dist/stdlib.md` and the Actions job summary.
Both browser modes must match every native result. A missing declaration,
runtime error or differing value fails the job. The report lists examples
by input. Coverage is measured only over those examples.

To expand coverage, add an example, select the upstream declarations it needs
in [compiler.ts](../packages/run-blood/scripts/compiler.ts) and rerun the
comparison. Keep programs that require native facilities on the compiled path.
Run `pnpm coverage:stdlib --update` to refresh the [checked-in table](stdlib.md)
after a passing run.

## Distribution

The hosted loader reuses the npm entry points. `auto.js` imports `index.js`
and scans the page. The compiler URL resolves against `index.js`, and
`blood-web.js` and `highlight.js` are dynamic imports. Keep the four
JavaScript files, `compiler.wasm.gz` and `notices/` together. The classic `blood.js` bundle still embeds the
compiler. Never include both loaders on the same page.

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

Update the versions in [the package manifest](../packages/run-blood/package.json) and [VS Code manifest](../packages/vscode/package.json) and check the release notes in the [MDX guide](../site/docs/guide.mdx).
Check the [GitHub README](../README.md) and [npm README](../packages/run-blood/README.md)
for version-specific instructions. GitHub shows the root file from main.
npm receives the package README only when a new version ships.
Run the build and tests above on the release commit. Upload exactly one
package archive with each stable release.

```sh
version=$(node -p 'require("./packages/run-blood/package.json").version')
archive="$PWD/dist/run-blood-$version.tgz"
pnpm --filter run-blood pack --out "$archive"
npm publish "$archive" --dry-run --access public
pnpm build:vscode
gh release create "v$version" "$archive" "dist/run-blood-html-$version.vsix" --target "$(git rev-parse HEAD)" --generate-notes
gh workflow run pages.yml --ref main
```

Publishing a stable GitHub release triggers the workflow. It validates the
archive against the tagged manifest, publishes with provenance and checks
npm's integrity value against the uploaded bytes. Rerunning a published
version only checks whether the archives match. Drafts, prereleases and
ordinary pushes do not publish. For a manual check, select **Publish to npm**
in Actions, run from `main`, enter a stable tag and leave **dry_run** enabled.
Check the GitHub release download and versioned loader in a clean browser.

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
