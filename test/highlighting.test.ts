import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { bloodLanguages } from "@run-blood/shiki";
import { createHighlighter } from "shiki";

test("text/blood uses Blood scopes without changing adjacent HTML or JavaScript", async () => {
  const grammar = JSON.parse(await readFile(".cache/site/editors/textmate/blood.tmLanguage.json", "utf8"));
  const highlighter = await createHighlighter({ themes: ["github-dark"], langs: bloodLanguages(grammar) });
  try {
    const attributes = [
      'type="text/blood"', "type='text/blood'", "type=text/blood",
      'data-title="a > b"\n type="text/blood"\n data-test'
    ];
    for (const attrs of attributes) {
      const html = `<script ${attrs}>pub fn main() -> i64 { 42 }</script>
<p>after</p>
<script type="module">const answer = 42</script>
<script data-type="text/blood">const value = 0</script>`;
      const { tokens } = highlighter.codeToTokens(html, {
        lang: "html", theme: "github-dark", includeExplanation: true
      });
      const scopes = (line: number, word: string) => tokens[line]
        .flatMap(t => t.explanation ?? [])
        .filter(e => e.content.includes(word))
        .flatMap(e => e.scopes.map(s => s.scopeName));
      const body = tokens.length - 4;
      assert.ok(scopes(body, "fn").includes("storage.type.blood"), attrs);
      assert.deepEqual(scopes(body + 1, "after"), ["text.html.basic"]);
      for (const line of [body + 2, body + 3]) assert.ok(scopes(line, "const").includes("source.js"));
    }
  } finally {
    highlighter.dispose();
  }
});
