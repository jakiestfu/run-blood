<div align="center">

<a href="https://jakiestfu.github.io/run-blood/"><img src="docs/assets/run-blood.svg" alt="Run Blood" width="360"></a>

**The easiest way to run Blood in the browser.**

[REPL](https://jakiestfu.github.io/run-blood/repl/) · [npm](https://www.npmjs.com/package/run-blood) · [Website](https://jakiestfu.github.io/run-blood/) · [Documentation](https://jakiestfu.github.io/run-blood/docs/) · [Examples](examples/) · [Feature matrix](#feature-matrix) · [FAQ](#faq) · [Releases](https://github.com/jakiestfu/run-blood/releases)

</div>

[![Run Blood showing an inline program and its output](docs/assets/hero.jpg)](https://jakiestfu.github.io/run-blood/)

**Run Blood is an unofficial browser runtime and loader for [Blood](https://github.com/anomalyco/blood) and [Blood Web](https://github.com/anomalyco/blood-web).**

Blood supplies the language, compiler and evaluator. Blood Web supplies the
UI framework and DOM renderer. Run Blood connects them to your page. It loads
`.blood` files, runs source in a worker and mounts interactive views on demand.
The browser supports a [subset of the standard library](https://jakiestfu.github.io/run-blood/docs/#browser-standard-library) and [Blood Web views](https://jakiestfu.github.io/run-blood/docs/#blood-web).

## Why Run Blood exists

A reader should be able to change a line in a tutorial and see what happens
without installing a toolchain. A bug report should be able to include a
[runnable example](https://jakiestfu.github.io/run-blood/repl/#example=tests).
A static site should be able to host an [interactive counter](https://jakiestfu.github.io/run-blood/repl/#example=counter)
without setting up an application build.

## Feature matrix

This checklist tracks the [hosted loader](https://jakiestfu.github.io/run-blood/auto.js).
Unchecked items are gaps in Run Blood’s browser support. The npm 0.1.1
loader still requires [explicit Blood Web attributes](https://jakiestfu.github.io/run-blood/docs/#blood-web).

### What Run Blood adds

- [x] Inline and external `.blood` scripts on static pages
- [x] Lightweight module loader with on-demand compiler loading
- [x] Single-file standalone runtime with the compiler included
- [x] [Install from npm with `npm install run-blood`](https://www.npmjs.com/package/run-blood)
- [x] Detect Blood Web apps and load the renderer on demand
- [x] [TypeScript API and automatic script loading](https://jakiestfu.github.io/run-blood/docs/#use-with-a-bundler) for bundlers
- [x] Browser workers, cancellation, output targets and DOM events
- [x] [Editable embeds](https://jakiestfu.github.io/run-blood/docs/#repl-and-embeds) and shareable URLs for programs, tests and Web previews
- [x] Local file editing, diagnostic jumps, HTML export and source downloads
- [ ] Multi-file editing and sharing in the REPL

### Running Blood source

- [x] Type checking, evaluation and captured console output
- [x] Multiple source files through script tags or the JavaScript API
- [x] Parameterless unit tests with individual verdicts
- [x] [Selected standard library functions](https://jakiestfu.github.io/run-blood/docs/#browser-standard-library)
- [ ] Complete standard library
- [ ] Native package resolution
- [ ] Property tests
- [ ] Parameterized tests
- [ ] Native compilation
- [ ] Verification workflows

### Running Blood Web

- [x] Mount and unmount trusted, precompiled v4 Wasm islands
- [x] Preview editable `web.App.from` components with default props
- [x] Render text, containers and buttons with stateful click handlers
- [ ] Form controls and input events in source previews
- [ ] Subscriptions in source previews
- [ ] Network commands in source previews
- [ ] Hydration in source previews
- [ ] Incremental updates in source previews
- [ ] Compile a complete Blood Web app to production Wasm in the browser

## FAQ

**When should I use this?**

Use it for runnable documentation, teaching, small experiments, bug reports
and embedding an existing compiled island. For a full application, build
with Blood Web and use its native tooling.

**Does the browser run real Blood?**

Yes. Blood's compiler and evaluator run as WebAssembly in a worker. Source
runs use an interpreter and a subset of the standard library. They do not
predict native performance.

**Is this the `bloodscript` package on npm?**

No. [BloodScript](https://github.com/Indosaram/bloodscript) is a separate
language with a compiler written in Blood. This project runs `.blood`
source directly. Its package name is `run-blood`. See the [installation guide](https://jakiestfu.github.io/run-blood/docs/#use-with-a-bundler)
for the current package.

**Does every visitor download the compiler?**

The lightweight loader fetches it on the first source run. A compiled
island skips that download. The standalone file always includes it.

**Where does shared code go?**

The REPL stores a snapshot in the URL fragment. Anyone with the link
can read it. Custom snippets open paused for review. No account or code
hosting service is required.

[Read the guide](https://jakiestfu.github.io/run-blood/docs/) · [Package source](packages/run-blood/) · [Maintenance](docs/maintenance.md) · [MIT license](LICENSE) · [Upstream notices](https://github.com/anomalyco/blood/blob/v0.0.28/THIRD-PARTY-NOTICES.md)
