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

  write("workspace.blood", 'Workspace { members: ["std", "compiler", "pkg/**", "web", "counter", "sample"] }\n');
  write("web/package.blood", 'Package { name: "web", src: ".", caps: [], deps: [Dep { name: "motion" }] }\n');
  write("compiler/package.blood", read("compiler/package.blood")
    .replace('deps: [Dep { name: "verify" }', 'deps: [Dep { name: "web" }, Dep { name: "verify" }'));
  const fixtureFile = "compiler/check/try_catch_join_e2e_tests.blood";
  const workspace = section(fixtureFile, "let cuts = blood.store_v2.Cuts", "    let entry_id = by_name")
    .replace(/    ops.push.*src\/app\.blood.*/, `    for i in 0..sources.len() {
        ops.push(.Upsert { unit: blood.ingest.SourceUnit { path: "src/$i.blood", batch: "app", text: sources[i].clone() } })
    }`)
    .replace("blood.drive.ImportFault.Rejected(fs) => {", `blood.drive.ImportFault.Rejected(fs) => {
            if checking { return script_import_errors(fs) }`);
  const check = section(fixtureFile, "let target0 = blood.query.CloseTarget", "    if !cs.is_clean()")
    .replace(".Roots([prod])", ".Roots(roots.clone())");
  write("compiler/check/script.blood", adapter("workspace.blood")
    .replace("// INSERT_WORKSPACE", workspace).replace("// INSERT_CHECK", check));
  write("compiler/drive/script_link.blood", section("compiler/drive/defer_e2e_tests.blood",
    "namespace blood.drive;", "priv fn dfr_run_entry")
      .replace("link_test_main(prog:", "link_test_main(preview: bool, prog:")
      .replace("compiler.EntryAbi.Report", "if preview { compiler.EntryAbi.Library } else { compiler.EntryAbi.Report }") +
    section("compiler/drive/query_v2_tests.blood", "fn evidence_request()", "\ntest "));
  write("compiler/diag/script.blood", "namespace blood.diag;\n" +
    section("compiler/diag/render_tests.blood", "priv fn render_diag_human_names(", "priv fn render_diag_json_inner("));
  copyFileSync("compiler/evaluate.blood", resolve(work, "compiler/eval/script.blood"));
  copyFileSync("compiler/main.blood", resolve(work, "compiler/drive/script.blood"));

  // Use upstream implementations, including their private helpers. Omit
  // declarations tied to native storage, OS handles, Unicode tables, float
  // codecs and other packages outside the browser workspace.
  const modules = [
    "core", "num", "bits", "copy", "vec", "slice", "mem", "mem/zeroable", "mem/buf_view_of",
    "ord", "simd", "text", "text/ops", "text/case", "text/utf8", "text/split", "text/fmt",
    "bytes", "bytes/ops", "bytes/set", "option", "result", "map", "map/ops", "map/table",
    "map/writes", "hash_fast", "json", "json/parse", "json/emit", "json/dom", "sort", "parse"
  ];
  const excluded = [
    /std\.(os\.|rt\.(rt_slice_mut_at|str_with_capacity|str_clear|str_reserve|str_zeroize|buf_flush_caches|crypto_volatile_zero_vec_u8))/,
    /std\.(Iter<|enc\.(Case|hex_decode)|BTreeMap|OrderedMap|text\.(with_capacity|reserve|upper_char))/,
    /\b(crc32|radix_sort_u32_mapped|radix_sort_u64_mapped|map_case_utf8|map_case|push_utf8_sso_chunks(_long)?)\b/,
    /\b(show_value_into|dbx_push_packed|json_digits|try_parse_f64_in|put_f64|put_f32|json_derive_open_object)\b/,
    /\b(json_get_f64_delim(_slow)?|get_f32_slow)\b|impl std.Json for f(32|64)/
  ];
  // Pinned modules put declarations at column zero. Keep attributes with
  // their declaration. Only Copy is a built-in derive in this workspace.
  const item = /^(?:@\w+(?:\([^)]*\))?\s+)*(?:pub |priv )?(?:fn |impl[< ]|enum |trait |struct |const |type |service |layer )/gm;
  function vmSource(name: string) {
    return read(`std/${name}.blood`)
      .replace(/^\s*\/\/.*$/gm, "").replace(/\n\s*\n/g, "\n")
      .replace(/@deriver\([^)]*\)/g, "")
      .replace(/@derive\(([^)]*)\)/g, (_, traits: string) => /\bCopy\b/.test(traits) ? "@derive(Copy)" : "")
      .replace(item, "\0$&").split("\0")
      .filter(source => !excluded.some(pattern => pattern.test(source)))
      .join("");
  }
  const lines = (file: string, pattern: RegExp) => read(file).split("\n").filter(line => pattern.test(line)).join("\n");
  const declaration = (file: string, prefix: string) => section(file, prefix, "\n}") + "\n}";
  const library = {
    ...Object.fromEntries(modules.map(name => [name, vmSource(name)])),
    asserts: 'namespace std; pub service std.r#test.Asserts { fn check(site: u64, ok: bool); } pub layer std.r#test.RecordAsserts: std.r#test.Asserts { fn check(site: u64, ok: bool) = @intrinsic("test_check"); }',
    rt: section("compiler/check/fixture_tests.blood", 'priv const FX_STD_RT: str = """\n', '"""').split('"""\n')[1]
      + "\n" + lines("std/rt/str.blood", /^pub const SSO_CEIL:/),
    extra: [
      "namespace std;",
      lines("std/perf.blood", /^pub fn std\.perf\.steps\(/),
      section("std/enc.blood", "priv const HEX_DIGITS:", "\n];") + "\n];",
      declaration("std/enc.blood", "pub fn std.enc.hex_digit_lower("),
      lines("std/time.blood", /^pub type std\.time\.(Month|Day) =/),
      declaration("std/time.blood", "pub enum std.time.Weekday {"),
      section("std/time.blood", "pub struct std.time.Date {", "/// Wall-clock time as nanoseconds"),
      section("std/time.blood", "priv const WEEKDAYS_SHORT:", "/// Packs "),
      ...["pub struct std.time.Duration", "pub fn std.time.seconds", "pub fn std.time.millis", "pub fn std.time.nanos"]
        .map(prefix => declaration("std/time.blood", prefix))
    ].join("\n"),
    random: "namespace std;\n" + section("std/rand.blood", "pub struct std.rand.Rng", "/// Count of") +
      section("std/rand.blood", "@overflow(wrap)\npub fn std.rand.splitmix_word", "/// An upper bound"),
    console: adapter("console.blood")
  };
  const files = Object.entries(library).map(([name, source]) =>
    `("${name}.blood", ${JSON.stringify(source).replaceAll("$", "\\u{24}")})`).join(",\n");
  write("compiler/drive/script_library.blood",
    `namespace blood.drive\npriv fn script_library() -> Vec<(str, str)> { [\n${files}\n] }\n`);

  // Export main for subsequent events in a mounted VM. WASI _start runs only once.
  const linker = resolve(work, "link.sh");
  writeFileSync(linker, '#!/bin/sh\nexec "$WASM_LD" --allow-undefined --export=main --strip-all -z stack-size=16777216 --max-memory=536870912 "$@"\n', { mode: 0o755 });
  const env = {
    ...process.env, BLOOD_TOOLCHAIN: "local", BLOOD_TOOLCHAIN_AUTO: "0",
    BLOOD_JOBS: "4", BLOOD_CACHE_DIR: resolve(work, "../build-cache"),
    BLOOD_CC: resolve(sdk, "bin/clang"), BLOOD_WASM_LD: resolve(sdk, "bin/wasm-ld")
  };
  execFileSync(blood, ["build", "blood.drive.script_main", "--offline", "--dev", "--opt", "z",
    "--target", "wasm32-wasip1", "-o", "compiler.wasm"], {
    cwd: work, stdio: "inherit", env: { ...env, BLOOD_WASM_LD: linker, WASM_LD: env.BLOOD_WASM_LD }
  });
  execFileSync(blood, ["build", "sample.main", "--offline", "--dev", "--opt", "z",
    "--target", "wasm32-wasip1", "-o", "sample.wasm"], { cwd: work, stdio: "inherit", env });
  // Only the compiled example opts into JSON props. Its original bw_call
  // stays unchanged and Blood Web still owns the wire schema and encoding.
  write("counter/package.blood", read("counter/package.blood").replace('["bw_call"]', '["bw_call", "rb_props"]'));
  write("counter/counter.blood", read("counter/counter.blood")
    .replace("Default, web.Wire)", "Default, std.Json, web.Wire)") + "\n" + adapter("props.blood"));
  execFileSync(blood, ["build", "counter.bw_call", "--offline", "--emit", "cdylib", "--opt", "z",
    "--lto", "full", "--target", "wasm32-unknown-unknown", "-o", "counter.wasm"],
    { cwd: work, stdio: "inherit", env });
}
