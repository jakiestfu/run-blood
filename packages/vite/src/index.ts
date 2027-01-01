import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { parse, serializeOuter, type DefaultTreeAdapterMap } from "parse5";
import { precompile } from "run-blood/build";
import { defaultClientConditions, normalizePath, type Plugin, type ResolvedConfig } from "vite";

type Element = DefaultTreeAdapterMap["element"];

function* scripts(node: DefaultTreeAdapterMap["node"]): Generator<Element> {
  if ("tagName" in node && node.tagName === "script" &&
      node.attrs.some(a => a.name === "type" && a.value === "text/blood")) yield node;
  if ("childNodes" in node) for (const child of node.childNodes) yield* scripts(child);
}

/** Compile .blood imports and replace local source tags in production HTML. */
export default function blood({ compiler = false }: { compiler?: boolean } = {}): Plugin {
  let config: ResolvedConfig;
  const programs = new Map<string, { id: string; compile: () => ReturnType<typeof precompile> }>();
  return {
    name: "run-blood",
    enforce: "pre",
    config(user, { command }) {
      if (compiler || command !== "build") return;
      const conditions = user.resolve?.conditions ?? defaultClientConditions;
      return { resolve: { conditions: [...conditions, "run-blood-prebuilt"] } };
    },
    configResolved(resolved) { config = resolved; },
    configureServer(server) {
      // Only serve modules Vite has resolved. Compile on first request, even in dev.
      server.middlewares.use((req, res, next) => {
        const program = programs.get(req.url ?? "");
        if (!program) return next();
        program.compile().then(({ bytes }) => {
          res.setHeader("Content-Type", "application/wasm");
          res.end(bytes);
        }, next);
      });
    },
    async transform(source, id) {
      if (id.endsWith(".blood")) {
        const compile = (onDependency: (file: string) => void) => precompile(source, { filename: id, onDependency });
        if (config.command === "serve") {
          const hash = createHash("sha256").update(id).update(source).digest("hex").slice(0, 16);
          const path = config.base + "@run-blood/" + hash + ".wasm";
          for (const [key, program] of programs) if (program.id === id) programs.delete(key);
          let build: ReturnType<typeof precompile> | undefined;
          // Dependency contents can change while the entry URL stays the same.
          programs.set(path, { id, compile: () => build ??= compile(() => { build = undefined; })
            .catch(error => { build = undefined; throw error; }) });
          // A literal new URL(path, import.meta.url) would make Vite resolve a disk asset.
          return 'const path = ' + JSON.stringify(path) + '; export default new URL(path, import.meta.url)';
        }
        const { fileName, bytes } = await compile(file => this.addWatchFile(file));
        const ref = this.emitFile({ type: "asset", fileName: [config.build.assetsDir, fileName].filter(Boolean).join("/"), source: bytes });
        return 'export default new URL(import.meta.ROLLUP_FILE_URL_' + ref + ', import.meta.url)';
      }
      const html = source;
      if (config.command !== "build" || !id.endsWith(".html") || !html.includes("text/blood")) return;
      const root = await realpath(config.root);
      const tags = [...scripts(parse(html, { sourceCodeLocationInfo: true }))];
      const emitted = new Set<string>();
      const libraries: Record<string, string> = Object.create(null);
      let result = "", cursor = 0;
      for (const [i, tag] of tags.entries()) {
        const attrs = new Map(tag.attrs.map(a => [a.name, a.value]));
        const src = attrs.get("src");
        if (src && /\.wasm(?:[?#]|$)/i.test(src)) continue;
        if (attrs.has("vite-ignore")) {
          if (!compiler) this.error("Browser source tags require blood({ compiler: true }).");
          continue;
        }
        const { startOffset, endOffset } = tag.sourceCodeLocation!;
        let filename = src ?? `${id}:inline-${i + 1}.blood`;
        if (attrs.has("data-test")) this.error("Use vite-ignore for browser-only Blood tests.");
        if (attrs.has("data-wasi")) this.error("Expected a .wasm command for data-wasi.");
        const web = attrs.has("data-mount") || attrs.has("data-props");
        if (web && (attrs.has("data-library") || attrs.has("data-output"))) {
          this.error("A Blood Web app cannot be a library or text output.");
        }
        let source = tag.childNodes.map(child => "value" in child ? child.value : "").join("");
        if (src !== undefined) {
          if (source.trim() || !/\.blood$/i.test(src) || /^(?:\w+:|\/\/)|[?#]/.test(src)) {
            this.error(`Expected a local .blood file or inline source in ${id}: ${src}`);
          }
          const file = await realpath(src.startsWith("/") ? resolve(root, "." + src) : resolve(dirname(id), src));
          const path = relative(root, file);
          if (isAbsolute(path) || path.startsWith("..") || !/\.blood$/i.test(file)) {
            this.error(`Expected a .blood file inside the Vite root: ${src}`);
          }
          filename = file;
          this.addWatchFile(file);
          source = await readFile(file, "utf8");
        }
        result += html.slice(cursor, startOffset);
        cursor = endOffset;
        if (attrs.has("data-library")) {
          libraries[filename] = source;
          continue;
        }
        const target = web ? "web" : attrs.has("data-output") ? "wasi" : undefined;
        const built = await precompile(source, { filename, libraries, target, onDependency: file => this.addWatchFile(file) });
        const fileName = [config.build.assetsDir, built.fileName].filter(Boolean).join("/");
        if (!emitted.has(fileName)) this.emitFile({ type: "asset", fileName, source: built.bytes });
        emitted.add(fileName);
        const url = config.base === "./" || !config.base
          ? normalizePath(relative(dirname(id), resolve(config.root, fileName)))
          : config.base + fileName;
        tag.childNodes = [];
        tag.attrs = tag.attrs.filter(attr => attr.name !== "src");
        tag.attrs.push({ name: "vite-ignore", value: "" }, { name: "src", value: url });
        if (built.target === "wasi") tag.attrs.push({ name: "data-wasi", value: "" });
        result += serializeOuter(tag);
      }
      if (cursor) return { code: result + html.slice(cursor), map: null };
    }
  };
}
