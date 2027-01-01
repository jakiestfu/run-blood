# vite-plugin-run-blood

Compile local `text/blood` scripts during a Vite production build. Visitors run
the resulting Wasm using [Run Blood](https://www.npmjs.com/package/run-blood). Development uses the
browser compiler so edits still run directly from source.

In a Vite 8 project, install the runtime and the optional build plugin.

```sh
npm install run-blood
npm install -D vite-plugin-run-blood
```

Import `run-blood/auto` in your browser entry. Enable the plugin in `vite.config.ts`.

```ts
import { defineConfig } from "vite";
import blood from "run-blood/vite";

export default defineConfig({ plugins: [blood()] });
```

Keep your original HTML.

```html
<script type="module" src="./main.ts"></script>
<body>
  <script type="text/blood">
    namespace math
    pub fn main() -> i64 { 6 * 7 }
  </script>
  <div id="app"></div>
  <script type="text/blood" src="./app.blood" data-mount="#app"></script>
</body>
```

- Use inline source or local `.blood` paths inside the Vite root. Leading
  slashes are root-relative. Other paths resolve beside the HTML file.
- Each entry includes the preceding `data-library` scripts. The build replaces
  static sources with content-hashed Wasm URLs and removes those library tags.
- Commands use `data-wasi`. Blood Web islands keep their mount and props.
  A compiler error fails the build. Guest code runs only in the browser.

With `run-blood/auto`, the production build leaves out both compiler
archives, saving about 44 MiB in the output directory. Development still
compiles source in the browser.

Use `blood({ compiler: true })` for pages that accept new source through
`window.RunBlood`, load source through `<blood-app>` or use `vite-ignore` for
browser tests and remote programs. Ignored scripts must be self-contained.
Importing the full `run-blood` JavaScript API directly also brings in the
compiler assets. Both archives load on demand.

See the [example project](https://github.com/jakiestfu/run-blood/tree/main/examples/vite)
or use the [Node API](https://jakiestfu.github.io/run-blood/docs/#build-with-node) with other build tools.
