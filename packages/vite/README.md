# vite-plugin-run-blood

[run-blood](https://www.npmjs.com/package/run-blood) compiles `text/blood` scripts in
the browser during development. This optional plugin compiles them during
`vite build` so visitors can skip the compiler download.

Install both packages in your Vite 8 project.

```sh
npm install run-blood
npm install -D vite-plugin-run-blood
```

In `main.ts`, load the script tags on the page.

```ts
import "run-blood/auto";
```

Enable the plugin in `vite.config.ts`. Choose `blood()` for fixed programs
or `blood({ compiler: true })` for pages that also compile source at runtime.
Importing `run-blood/repl` includes the browser compiler assets for editable
programs. The editor downloads them when it needs to compile source.
The dev server always has a compiler. Test production with `vite preview`.

```ts
import { defineConfig } from "vite";
import blood from "run-blood/vite";

export default defineConfig({ plugins: [blood()] });
```

Try it in `index.html`.

```html
<script type="module" src="./main.ts"></script>
<body>
  <script type="text/blood">
    namespace math
    pub fn main() -> i64 { 6 * 7 }
  </script>
</body>
```

Run `vite build` to emit a Wasm file and a page that displays **42**.

- Use inline source or local `.blood` paths inside the Vite root. Leading
  slashes are root-relative. Other paths resolve beside the HTML file.
- Namespaces resolve automatically beside the entry file. Calling
  `tools.math.add` loads `tools/math.blood`, including for JavaScript imports.
- Each entry includes the preceding `data-library` scripts. The build replaces
  static sources with content-hashed Wasm URLs and removes those library tags.
- Commands use `data-wasi`. Blood Web islands keep their mount and props.
  A compiler error fails the build. Guest code runs only in the browser.

You can also import a file from JavaScript. The default export is a Wasm
`URL` for `mount()` or `runWasm()`. The dev server compiles it on first
request. Production builds emit a content-hashed asset. Add `?raw` to
import the source text instead.

```ts
/// <reference types="run-blood/client" />
import { mount } from "run-blood";
import score from "./app.blood";

await mount("#app", score, { load: "visible" });
```

By default, production builds leave out both compiler archives for
`run-blood` and `run-blood/auto`, saving about 44 MiB in the output directory.

Calls such as `run()` and `check()` need `compiler: true` in production.
The same applies to source URLs in `<blood-app>` and `vite-ignore` tags
for browser tests and remote programs. Ignored scripts must be self-contained.

See the [example project](https://github.com/jakiestfu/run-blood/tree/main/examples/vite)
or use the [Node API](https://jakiestfu.github.io/run-blood/docs/#build-with-node) with other build tools.
