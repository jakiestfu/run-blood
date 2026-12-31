<div align="center">

<a href="https://jakiestfu.github.io/blood-script/"><img src="docs/assets/blood-script.svg" alt="Blood Script" width="360"></a>

**The easiest way to run Blood in the browser.**

[Playground](https://jakiestfu.github.io/blood-script/playground/) · [Website](https://jakiestfu.github.io/blood-script/) · [Documentation](docs/README.md) · [Examples](examples/) · [Feature matrix](#feature-matrix) · [FAQ](#faq) · [Releases](https://github.com/jakiestfu/blood-script/releases)

</div>

[![Blood Script running a live inline Blood program in the browser](docs/assets/hero.jpg)](https://jakiestfu.github.io/blood-script/)

## Why Blood Script exists

A reader should be able to change a line in a tutorial and see what happens
without installing a toolchain. A bug report should be able to include a
[runnable example](https://jakiestfu.github.io/blood-script/playground/#example=tests).
A static site should be able to host an [interactive counter](https://jakiestfu.github.io/blood-script/playground/#example=counter)
without setting up an application build.

Blood Script makes those workflows possible. [Blood](https://github.com/anomalyco/blood)
provides the compiler and evaluator. [Blood Web](https://github.com/anomalyco/blood-web)
provides the UI framework and browser renderer. This unofficial project
connects both to HTML, JavaScript and a shareable playground.

## Feature matrix

Checked items work in the browser today. Unchecked items mark gaps in
Blood Script's integration. They do not describe limitations of the upstream projects.

### What Blood Script adds

- [x] Inline and external `.blood` scripts on static pages
- [x] Lightweight module loader with on-demand compiler loading
- [x] Single-file standalone runtime with the compiler included
- [x] [Installable `run-blood` tarball](docs/README.md#use-with-a-bundler)
- [ ] Install by name from the public npm registry
- [x] [TypeScript API and automatic script loading](docs/README.md#use-with-a-bundler) for bundlers
- [x] Browser workers, cancellation, output targets and DOM events
- [x] [Editable embeds](docs/README.md#playground-and-embeds) and shareable URLs for programs, tests and Web previews
- [x] Local file editing, diagnostic jumps, HTML export and source downloads
- [ ] Multi-file editing and sharing in the playground

### Running Blood source

- [x] Type checking, evaluation and captured console output
- [x] Multiple source files through script tags or the JavaScript API
- [x] Parameterless unit tests with individual verdicts
- [x] [Selected standard library functions](docs/README.md#browser-standard-library)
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
source directly. Its package name is `run-blood`. See the [installation guide](docs/README.md#use-with-a-bundler)
for the current package.

**Does every visitor download the compiler?**

The lightweight loader fetches it on the first source run. A compiled
island skips that download. The standalone file always includes it.

**Where does shared code go?**

The playground stores a snapshot in the URL fragment. Anyone with the link
can read it. Custom snippets open paused for review. No account or code
hosting service is required.

[Read the guide](docs/README.md) · [Maintenance](docs/maintenance.md) · [MIT license](LICENSE) · [Upstream notices](https://github.com/anomalyco/blood/blob/v0.0.28/THIRD-PARTY-NOTICES.md)
