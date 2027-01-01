import type { LanguageRegistration } from "shiki";
import html from "shiki/langs/html.mjs";

// Let HTML finish its opening-tag rule before switching languages. Matching
// the entire tag here would miss attributes split across multiple lines.
const selector = "L:text.html.basic meta.embedded.block.html - meta.tag.metadata.script.start.html - source - string - comment - meta.embedded.block.blood";
export function scriptInjection(scope: string) {
  const script = {
    begin: String.raw`(?i)(?<!\S)(type)\s*=\s*("text/blood"|'text/blood'|text/blood(?=[\s>]))`,
    beginCaptures: {
      1: { name: "entity.other.attribute-name.html" },
      2: { name: "string.quoted.html" }
    },
    end: String.raw`(<)(?=/(?i:script))`,
    endCaptures: { 1: { name: "punctuation.definition.tag.begin.html" } },
    patterns: [
      {
        begin: ">", end: "(?=</(?i:script))",
        contentName: "meta.embedded.block.blood",
        patterns: [{ include: scope }]
      },
      { include: "text.html.basic#attribute" }
    ]
  };
  return { scopeName: "blood.injection", injectionSelector: selector, patterns: [script] };
}

/** Register these together instead of loading the default HTML grammar. */
export function bloodLanguages(grammar: LanguageRegistration): LanguageRegistration[] {
  if (grammar.scopeName !== "source.blood") throw Error("Expected the source.blood TextMate grammar");
  return [
    { ...grammar, name: "blood" },
    ...html.map(lang => lang.name !== "html" ? lang : {
      ...lang,
      embeddedLangs: [...(lang.embeddedLangs ?? []), "blood"],
      injections: { ...lang.injections, [selector]: { patterns: scriptInjection(grammar.scopeName).patterns } }
    })
  ];
}
