import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export function compile(work: string, blood: string, sdk: string) {
  const read = (file: string) => readFileSync(resolve(work, file), "utf8");
  const write = (file: string, text: string) => writeFileSync(resolve(work, file), text);
  const adapter = (file: string) => readFileSync("compiler/" + file, "utf8");

  // These in-memory workspace and linking APIs only ship in Blood's test
  // modules. Expose the selected declarations in a disposable source tree.
  function section(file: string, first: string, until: string) {
    const source = read(file);
    const start = source.indexOf(first);
    const end = source.indexOf(until, start + first.length);
    if (start < 0 || end < 0) throw Error(`Missing Blood source section in ${file}: ${first}`);
    return source.slice(start, end);
  }

  write("workspace.blood", 'Workspace { members: ["std", "compiler", "pkg/**"] }\n');
  write("compiler/check/script.blood", section("compiler/check/try_catch_join_e2e_tests.blood",
    "namespace blood.check;", "/// Load, check, close, link, and run"));
  write("compiler/drive/script_link.blood", section("compiler/drive/defer_e2e_tests.blood",
    "namespace blood.drive;", "priv fn dfr_run_entry") +
    section("compiler/drive/query_v2_tests.blood", "fn evidence_request()", "\ntest "));
  write("compiler/diag/script.blood", "namespace blood.diag;\n" +
    section("compiler/diag/render_tests.blood", "priv fn render_diag_human_names(", "priv fn render_diag_json_inner("));
  copyFileSync("compiler/evaluate.blood", resolve(work, "compiler/eval/script.blood"));
  copyFileSync("compiler/main.blood", resolve(work, "compiler/drive/script.blood"));

  // Assemble the small VM-compatible standard library from the pinned sources.
  const fixture = (file: string, name: string) =>
    section("compiler/check/" + file, `priv const ${name}: str = """\n`, '"""').split('"""\n')[1];
  const lines = (file: string, pattern: RegExp) => read(file).split("\n").filter(line => pattern.test(line)).join("\n");
  const library = {
    rt: fixture("fixture_tests.blood", "FX_STD_RT"),
    vec: fixture("catch_e2e_tests.blood", "CE_VEC_STD"),
    options: fixture("catch_e2e_tests.blood", "CE_STD"),
    core: [
      "namespace std;",
      section("std/core.blood", "@prelude\npub trait std.Show", "/// An `f64`"),
      lines("std/copy.blood", /^@prelude pub trait std\./),
      lines("std/num.blood", /^pub fn std\.[ui]\d+\.to_[ui]\d+\(/)
    ].join("\n"),
    text: adapter("decimal.blood") + lines("std/text.blood", /^pub fn std\.text\.(byte|len|concat|push)\(/),
    console: adapter("console.blood")
  };
  const files = Object.entries(library).map(([name, source]) =>
    `("${name}.blood", ${JSON.stringify(source)})`).join(",\n");
  write("compiler/drive/script_library.blood",
    `namespace blood.drive\npriv fn script_library() -> Vec<(str, str)> { [\n${files}\n] }\n`);

  const linker = resolve(work, "link.sh");
  writeFileSync(linker, '#!/bin/sh\nexec "$WASM_LD" --allow-undefined --strip-all -z stack-size=16777216 --max-memory=536870912 "$@"\n', { mode: 0o755 });
  execFileSync(blood, ["build", "blood.drive.script_main", "--dev", "--opt", "z",
    "--target", "wasm32-wasip1", "-o", "compiler.wasm"], {
    cwd: work, stdio: "inherit",
    env: {
      ...process.env, BLOOD_TOOLCHAIN: "local", BLOOD_TOOLCHAIN_AUTO: "0",
      BLOOD_JOBS: "4", BLOOD_CACHE_DIR: resolve(work, "../build-cache"),
      BLOOD_CC: resolve(sdk, "bin/clang"), BLOOD_WASM_LD: linker,
      WASM_LD: resolve(sdk, "bin/wasm-ld")
    }
  });
}
