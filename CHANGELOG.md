# Changelog

## Unreleased

- **Breaking change.** Removed `format`, `runJSON`, `project.runJSON`, `runWasmJSON` and the `BloodFormatter` type. Call your formatter directly. For JSON, use `JSON.parse(await run(source))` or pass `JSON.stringify(input)` as `stdin` to `runWasm` and parse the output.

## 0.8.1

- Give the REPL a single resize handle, remove the editor’s red focus stripe and give Run equal spacing in compact and embedded toolbars.

## 0.8.0

- Embed a native `<blood-repl>` with `run-blood/repl`. The editor uses Shadow DOM and the runtime’s JavaScript options. Projects open paused by default.
- Pass a label-to-source map to `repl.examples` to add an example picker. The full REPL uses the same control.
- Share file tabs, output and Run/Stop behavior across both editors. Built-in programs and Blood Web examples load precompiled Wasm until edited.
- Reserve space while the homepage editor loads. Scroll file tabs horizontally or set `tab-overflow="wrap"`.
- Use a shorter GitHub Pages workflow for site-only changes. Release both packages together to keep their peer ranges aligned.

## 0.7.0

- Load local namespaces automatically. Calling `math.add` finds `math.blood` beside the entry file in the browser, Vite and Node builds with an absolute filename.
- Import `.blood` files with [run-blood/vite](packages/vite/). Imports return Wasm URLs for `mount()` or `runWasm()`. Use `?raw` for source text.
- Vite production builds omit the compiler by default. Use `blood({ compiler: true })` when the page also runs source supplied at runtime.
- Mount Blood Web apps with a selector or element. Derive `std.Json` and `web.Wire` on `Props` to accept JSON without writing an adapter.
- Wait for eager scripts with `ready()` or an individual app with `whenMounted()`. Failed library loads reject dependent mount waits.
- Defer apps with `data-load="visible"` and exchange JSON through `send()` and `on()`.
- The [site](apps/site/) uses precompiled Blood Web components. A failed component can be retried without reloading the page. Guide examples work independently of navigation.

Try the [four runnable examples](examples/).
