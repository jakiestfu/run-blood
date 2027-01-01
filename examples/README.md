# Run Blood examples

| Example | What to try |
| --- | --- |
| [Inline HTML](inline/index.html) | Open the file in a browser. Change `6 * 7`, reload and check the result. |
| [Local namespaces](files/) | Serve the folder over HTTP. The program and test both find `math.blood` automatically. |
| [Blood Web messages](messages/) | Click the counter to send its count to JavaScript. Reset it from JavaScript with `send()`. |
| [Vite imports](vite/) | Inspect the Wasm URL imported in `main.ts`. The production build displays a greeting and 42 without the compiler archives. |

The first two examples use the public CDN. The messages example uses the current
checkout’s module loader in `dist/`. From the repository root, run the following
commands to build it and serve the examples on localhost.

```sh
pnpm install --frozen-lockfile
pnpm build
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [inline](http://127.0.0.1:8000/examples/inline/),
[files](http://127.0.0.1:8000/examples/files/) or
[messages](http://127.0.0.1:8000/examples/messages/). Each page runs independently.

For the [Vite project](vite/), run `pnpm dev` from the repository root.
To inspect production output, run the following commands after `pnpm build`.

```sh
pnpm --filter run-blood-example build
pnpm --filter run-blood-example exec vite preview
```

More examples cover the [standalone loader](standalone/), [Blood Web](web/)
and a [WASI command](wasm/). The Blood Web gallery uses assets from `pnpm build:site`.
