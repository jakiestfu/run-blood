import { readFile } from "node:fs/promises";
import { evaluate } from "@mdx-js/mdx";
import { bloodLanguages } from "@run-blood/shiki";
import { h } from "preact";
import * as jsx from "preact/jsx-runtime";
import { render } from "preact-render-to-string";
import slug from "rehype-slug";
import gfm from "remark-gfm";
import { createHighlighterCore, createOnigurumaEngine } from "shiki";
import githubDark from "shiki/themes/github-dark.mjs";
import typescript from "shiki/langs/typescript.mjs";
import shell from "shiki/langs/shellscript.mjs";

// MDX runs only at build time, on the guide checked into this repository.
export async function guide(grammarPath: string) {
  const mdx = await readFile("docs/guide.mdx", "utf8");
  const { default: Guide } = await evaluate(mdx, {
    ...jsx, remarkPlugins: [gfm], rehypePlugins: [slug]
  });
  function Demo({ mode = "run" }: { mode?: string }) {
    return h("div", { class: "demo", "data-mode": mode },
      h("button", { type: "button" }, mode === "test" ? "Run tests" : "Run"),
      h("a", { href: "../repl/" }, "Open in REPL"),
      h("div", { role: "status" }));
  }
  const grammar = JSON.parse(await readFile(grammarPath, "utf8"));
  const highlighter = await createHighlighterCore({
    engine: createOnigurumaEngine(import("shiki/wasm")),
    themes: [githubDark],
    langs: [...bloodLanguages(grammar), typescript, shell]
  });
  function code({ className, children }: JSX.IntrinsicElements["code"]) {
    if (typeof children !== "string" || typeof className !== "string" || !className.startsWith("language-")) {
      return h("code", null, children);
    }
    const lang = className.slice("language-".length);
    const { tokens } = highlighter.codeToTokens(children, { lang, theme: "github-dark" });
    // Preact escapes every token. Copy, Run and REPL links read the original text.
    return h("code", { className }, tokens.map((line, index) => [
      index ? "\n" : "", line.map(t => h("span", { style: { color: t.color } }, t.content))
    ]));
  }
  let article: string;
  try {
    article = render(Guide({ components: { Demo, code } }));
  } finally {
    highlighter.dispose();
  }
  const headings = [...article.matchAll(/<h([23]) id="([^"]+)">([^<]+)<\/h[23]>/g)];
  const links = headings.map(([, level, id, title]) =>
    h("a", { href: "#" + id, class: "level-" + level }, title));
  const sections = headings.map((heading, i) => {
    const content = article.slice(heading.index, headings[i + 1]?.index);
    const terms = [...content.matchAll(/<code>([^<]+)<\/code>/g)].map(m => m[1].toLowerCase());
    return { level: heading[1], id: heading[2], title: heading[3], keywords: [...new Set(terms)].join(" ") };
  });
  return { article, sections, links: render(h("nav", { "aria-label": "On this page" }, links)) };
}
