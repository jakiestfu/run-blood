import { createHighlighterCore, type LanguageRegistration } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import dark from "shiki/themes/github-dark.mjs";

declare const BLOOD_GRAMMAR: LanguageRegistration;

const highlighter = createHighlighterCore({
  engine: createJavaScriptRegexEngine(),
  themes: [dark],
  langs: [{ ...BLOOD_GRAMMAR, name: "blood" }]
});

self.onmessage = async ({ data: text }: MessageEvent<string>) => {
  const { tokens } = (await highlighter).codeToTokens(text, { lang: "blood", theme: "github-dark" });
  self.postMessage({ text, tokens });
};
