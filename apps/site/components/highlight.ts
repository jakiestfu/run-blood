import { bloodLanguages } from "@run-blood/shiki";
import { createHighlighterCore, type LanguageRegistration } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import dark from "shiki/themes/github-dark.mjs";

declare const BLOOD_GRAMMAR: LanguageRegistration;

const highlighter = createHighlighterCore({
  engine: createJavaScriptRegexEngine(),
  themes: [dark],
  langs: bloodLanguages(BLOOD_GRAMMAR)
});

self.onmessage = async ({ data: { text, lang } }: MessageEvent<{ text: string; lang: string }>) => {
  const { tokens } = (await highlighter).codeToTokens(text, { lang, theme: "github-dark" });
  self.postMessage({ text, tokens });
};
