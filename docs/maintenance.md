# Maintaining Blood Script

## Building the evaluator

`pnpm build` generates both the standalone browser script and the npm module.
The first build needs network access, a few GiB of scratch space and a
supported build host. The resulting Wasm is independent of that host.

1. [scripts/engine.ts](../scripts/engine.ts) pins Blood
   [0.0.26](https://github.com/anomalyco/blood/tree/5e39bf1df33b6f948a10ad29dc8060682bf0233d)
   and WASI SDK 35. It verifies the SHA-256 of each downloaded archive before
   extracting it. The native compiler and SDK run in a temporary workspace
   outside the checkout. No global Blood installation is required.
2. [scripts/compiler.ts](../scripts/compiler.ts) exposes the upstream compiler's
   in-memory workspace, linker and diagnostic helpers in that workspace.
   These are internal APIs normally compiled only for Blood's own tests.
   It builds a small library from Anomaly's VM fixtures and `std` sources
   plus our decimal formatting, console and [library helpers](../compiler/library.blood).
3. [compiler/main.blood](../compiler/main.blood) reads a NUL-separated mode,
   entry file and optional libraries. [compiler/workspace.blood](../compiler/workspace.blood)
   places all user files in the same unprivileged package, then checks and
   links the requested program or test roots. Programs using Stdio run with
   an in-memory provider. The evaluator allows two million steps per entry
   or test. The worker forwards a successful `+` payload (text or a JSON array
   of alternating test names and verdicts) or an error. [src/runtime.ts](../src/runtime.ts)
   maps `@` diagnostics from file indices and UTF-8 byte spans to named source
   excerpts. Errors without spans use `!`.
4. [scripts/build.ts](../scripts/build.ts) bundles the TypeScript worker and
   browser entries. It embeds the verified upstream notices and compressed
   evaluator in `dist/blood.js`. The npm tarball uses the separate asset and
   notices instead. No compiler or generated JavaScript belongs in Git.

Archives in `.cache/blood/` are named by checksum. The compiled engine is
keyed by the build scripts and adapter sources. An input change recompiles
the engine. Moving the cache aside forces a fresh download and rebuild.

## Updating Blood

- Update the source commit, release URLs, versions and verified archive
  digests together. Check the helper selections against upstream source
  and review the Wasm imports in `src/evaluator.worker.ts`.
- Update the version and approximate sizes in the README. Preserve the
  upstream MIT license, Unicode license and third-party notices.
- Run `pnpm install --frozen-lockfile`, `pnpm test` and
  `pnpm pack --pack-destination dist`. Install the tarball in a clean app.
  Check that it contains one compressed evaluator and no standalone bundle.
  The standalone example must load from a separate origin without a Wasm
  request.

## GitHub Pages

`pnpm build:site` assembles the landing page and [playground](../site/playground/)
in `dist/site/`. Both run the standalone script offered for download.
Copy buttons use the public script URL so snippets work on a separate origin.

The layout, mark, ink filters and typefaces come from the pinned
[Blood website source](https://github.com/anomalyco/blood/tree/v0.0.26/site).
The site build copies Anomaly's MIT notice and the OpenMono and Anton
font licenses alongside the page. Keep those files with the site.

The Pages workflow builds and tests the runtime on pushes to main, archives
the runtime and deploys only the site directory. See the
[workflow runs](https://github.com/jakiestfu/blood-script/actions/workflows/pages.yml).
The README hero is a screenshot of the deployed page at 840 × 690 CSS
pixels, captured at 2× after the fonts and live example have loaded.
