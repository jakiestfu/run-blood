# Contributing to run-blood

Start with one question. **Does this make it easier to run existing Blood or Blood Web code in a browser?**

Keep language behavior in Blood and rendering in Blood Web. The
[architecture](architecture.md) explains where the browser integration fits.
For bugs, include a small Blood program and the browser version. Report
[security issues privately](SECURITY.md).

## Local checks

Use Node 24 and pnpm 12.31.0 on Apple silicon with macOS 15+ or Linux on
x64 or arm64. Install `patch` if it is missing. The [first build](docs/maintenance.md#building-the-toolchain)
downloads about 360 MiB of tools.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium --only-shell
pnpm test
pnpm test:budgets
```

`pnpm test` builds the site, checks types and runs the browser and standard
library tests. After building, run `pnpm --filter @run-blood/site dev` to work
on the [site](apps/site/). The separate Vite example uses `pnpm dev`.

## Documentation

Edit the [MDX guide](apps/site/docs/guide.mdx) for browser integration. Link
to [Blood](https://github.com/anomalyco/blood/tree/dev/docs/guide) and
[Blood Web](https://github.com/anomalyco/blood-web/tree/dev/examples/docs/content)
for language and framework behavior. Keep compiler internals in
[architecture.md](architecture.md) and release steps in [maintenance](docs/maintenance.md).

Run `pnpm test:site` for the guide, REPL and homepage. To preview the
production build, run `pnpm --filter @run-blood/site preview` afterwards.

## Pull requests

Explain the user-visible change and how you tested it. Add a regression
test for a fix. For API changes, update the [guide](apps/site/docs/guide.mdx)
and examples. Leave generated files and version bumps out of the pull request.
CI tests both packed packages. Only pushes to `main` can publish to npm.
