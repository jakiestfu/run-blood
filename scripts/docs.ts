import { readFile } from "node:fs/promises";
import { evaluate } from "@mdx-js/mdx";
import { h } from "preact";
import * as jsx from "preact/jsx-runtime";
import { render } from "preact-render-to-string";
import slug from "rehype-slug";
import gfm from "remark-gfm";

// MDX runs only at build time, on the guide checked into this repository.
export async function guide() {
  const mdx = await readFile("site/docs/guide.mdx", "utf8");
  const { default: Guide } = await evaluate(mdx, {
    ...jsx, remarkPlugins: [gfm], rehypePlugins: [slug]
  });
  function Demo({ mode = "run" }: { mode?: string }) {
    return h("div", { class: "demo", "data-mode": mode },
      h("button", { type: "button" }, mode === "test" ? "Run tests" : "Run"),
      h("a", { href: "../repl/" }, "Open in REPL"),
      h("div", { role: "status" }));
  }
  const article = render(Guide({ components: { Demo } }));
  const links = Array.from(article.matchAll(/<h([23]) id="([^"]+)">([^<]+)<\/h[23]>/g),
    ([, level, id, title]) => h("a", { href: "#" + id, class: "level-" + level }, title));
  return { article, links: render(h("nav", { "aria-label": "On this page" }, links)) };
}
