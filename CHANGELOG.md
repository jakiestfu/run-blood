# Changelog

## 0.7.0

- Load local namespaces automatically. Calling `math.add` finds `math.blood` beside the entry file in the browser, Vite and Node builds with an absolute filename.

- Import `.blood` files with [run-blood/vite](packages/vite/). Imports return Wasm URLs for `mount()` or `runWasm()`. Use `?raw` for source text.
- Vite production builds omit the compiler by default. Use `blood({ compiler: true })` when the page also runs source supplied at runtime.
- Mount Blood Web apps with a selector or element. Derive `std.Json` and `web.Wire` on `Props` to accept JSON without writing an adapter.
- Wait for eager scripts with `ready()` or an individual app with `whenMounted()`. Failed library loads reject dependent mount waits.
- Defer apps with `data-load="visible"` and exchange JSON through `send()` and `on()`.
- The [site](apps/site/) uses precompiled Blood Web components. A failed component can be retried without reloading the page. Guide examples work independently of navigation.

Try the [four runnable examples](examples/).
