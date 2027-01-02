# Run Blood website

[Home](https://jakiestfu.github.io/run-blood/) · [REPL](https://jakiestfu.github.io/run-blood/repl/) · [Docs](https://jakiestfu.github.io/run-blood/docs/)

The site uses run-blood twice. [Vite](vite.config.ts) compiles the site's
Blood Web components ahead of time. The browser compiles the programs you
edit in the playground.

| Page | Blood Web | Browser integration |
| --- | --- | --- |
| [Home](index.html) | [Example toolbar](home/toolbar.blood) | [Switch examples and run edits](home/main.ts) |
| [REPL](repl/) | [Project controls and dialogs](repl/editor.blood) | [Open, import and share projects](repl/main.ts) |
| [Docs](docs/guide.mdx) | [Table of contents](components/navigation.blood) | [Run examples in the guide](docs/main.ts) |

Both editors use the [`<blood-repl>` component](../../packages/run-blood/src/repl.ts).
The [scorekeeper](../../examples/web/score.blood) is the same file on both pages.

The homepage and docs share [Blood’s ink effect](components/ink.blood).
The [browser code](components/background.ts) loads on the first background
press or click and respects reduced motion.

Edit page titles, descriptions and routes in [metadata.ts](metadata.ts).
`pnpm build:site` writes the canonical links, Open Graph and X tags into the
HTML and generates [sitemap.xml](https://jakiestfu.github.io/run-blood/sitemap.xml).
Playwright Chromium renders the homepage hero into a 1200 × 630 `og.jpg`
beside each page in `dist/site/`. The Docs and REPL cards include their page
labels. Shared code in REPL links stays out of the previews.

From the repository root, follow the [setup instructions](../../CONTRIBUTING.md#local-checks) and run
`pnpm --filter @run-blood/site dev`. To test the production build, run
`pnpm test:site` followed by `pnpm --filter @run-blood/site preview`.
