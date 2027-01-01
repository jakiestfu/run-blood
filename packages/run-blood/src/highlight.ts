import { createHighlighterCore, type LanguageRegistration } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import dark from "shiki/themes/github-dark.mjs";

declare const LANGUAGES: LanguageRegistration[];
const highlighter = createHighlighterCore({
  engine: createJavaScriptRegexEngine(), themes: [dark], langs: LANGUAGES
});

export async function highlight(source: string, language: "blood" | "html" = "blood") {
  return (await highlighter).codeToHtml(source, { lang: language, theme: "github-dark" });
}
