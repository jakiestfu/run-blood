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

Enable the plugin in `vite.config.ts`.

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
- Each entry includes the preceding `data-library` scripts. The build replaces
  static sources with content-hashed Wasm URLs and removes those library tags.
- Commands use `data-wasi`. Blood Web islands keep their mount and props.
  A compiler error fails the build. Guest code runs only in the browser.

With `run-blood/auto`, the production build leaves out both compiler
archives, saving about 44 MiB in the output directory.

Use `blood({ compiler: true })` for pages that accept new source through
`window.RunBlood`, load source through `<blood-app>` or use `vite-ignore` for
browser tests and remote programs. Ignored scripts must be self-contained.
Importing the full `run-blood` JavaScript API directly also brings in the
compiler assets. Both archives load on demand.

See the [example project](https://github.com/jakiestfu/run-blood/tree/main/examples/vite)
or use the [Node API](https://jakiestfu.github.io/run-blood/docs/#build-with-node) with other build tools.
