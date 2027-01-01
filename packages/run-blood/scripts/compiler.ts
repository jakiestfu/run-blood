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

  // Assemble the small VM-compatible standard library from the pinned sources.
  const fixture = (file: string, name: string) =>
    section("compiler/check/" + file, `priv const ${name}: str = """\n`, '"""').split('"""\n')[1];
  const lines = (file: string, pattern: RegExp) => read(file).split("\n").filter(line => pattern.test(line)).join("\n");
  const declaration = (file: string, prefix: string) =>
    section(file, prefix, "\n}") + "\n}";
  const library = {
    asserts: 'namespace std; pub service std.r#test.Asserts { fn check(site: u64, ok: bool); } pub layer std.r#test.RecordAsserts: std.r#test.Asserts { fn check(site: u64, ok: bool) = @intrinsic("test_check"); }',
    extra: [
      adapter("library.blood"),
      ...["bool", "u8", "u16", "u32", "u64", "i8", "i16", "i32", "i64"].map(type =>
        `impl std.Json for ${type} { fn write_json(value: Self, mut out: str) { std.Show.show(value, mut out) } }`),
      ...["new", "len", "push", "pop", "get", "get_cloned", "try_pop", "swap", "swap_remove", "set", "clear", "truncate",
        "fold", "map", "filter", "find_index", "filled", "with_capacity", "from_fn", "reverse",
        "insert", "remove", "try_remove", "slice", "reserve", "append_cloned"].map(name =>
        declaration("std/vec.blood", "pub fn std.Vec." + name + "<")),
      lines("std/vec.blood", /^priv fn (vec_slice_mut_raw|grow|truncate_len_raw)</),
      declaration("std/vec.blood", "priv fn remove_in_bounds<"),
      declaration("std/vec.blood", "pub fn std.buf.reserve<"),
      declaration("std/slice.blood", "pub fn std.slice.to_vec<"),
      section("std/slice.blood", "priv fn slice_swap_raw<", "/// Sets every element"),
      declaration("std/text/ops.blood", "pub fn std.text.is_empty("),
      ...["scalar_len", "is_char_boundary", "get_view", "floor_char_boundary"].map(name =>
        declaration("std/text/utf8.blood", "pub fn std.text." + name + "(")),
      lines("std/text.blood", /^pub fn std\.text\.trim_(start|end)_view\(/),
      section("std/text/case.blood", "pub fn std.text.is_ascii_space(", "@inline(always)"),
      ...["push_byte", "push_bool", "push_scalar", "trim_view", "skip_bytes", "rskip_bytes", "find_byte_from"].map(name => declaration("std/text.blood", "pub fn std.text." + name + "(")),
      ...["priv fn ws_start(", "priv fn ws_end(", "pub fn std.text.starts_with(", "pub fn std.text.ends_with("]
        .map(prefix => declaration("std/text.blood", prefix)),
      declaration("std/num.blood", "pub struct Malformed {"),
      declaration("std/num.blood", "pub fn std.i64.div_floor("),
      declaration("std/num.blood", "pub fn std.i64.rem_floor("),
      lines("std/time.blood", /^pub type std\.time\.(Month|Day) =/),
      declaration("std/time.blood", "pub enum std.time.Weekday {"),
      section("std/time.blood", "pub struct std.time.Date {", "/// Faster"),
      section("std/time.blood", "pub const std.time.CIVIL_MIN_DAY:", "/// [[add_days]]"),
      declaration("std/time.blood", "priv fn checked_year("),
      declaration("std/time.blood", "pub fn std.time.add_months("),
      section("std/time.blood", "priv const WEEKDAYS_SHORT:", "/// Packs "),
      ...["pub struct std.time.Duration", "pub fn std.time.seconds", "pub fn std.time.millis"]
        .map(prefix => declaration("std/time.blood", prefix))
    ].join("\n"),
    random: "namespace std;\n" + section("std/rand.blood", "pub struct std.rand.Rng", "/// Count of") +
      section("std/rand.blood", "@overflow(wrap)\npub fn std.rand.splitmix_word", "/// An upper bound"),
    rt: fixture("fixture_tests.blood", "FX_STD_RT"),
    vec: "namespace std;\n@prelude\n" + declaration("std/vec.blood", "pub struct std.Vec<"),
    options: fixture("catch_e2e_tests.blood", "CE_STD"),
    core: [
      "namespace std;",
      section("std/core.blood", "@prelude\npub trait std.Show", "/// An `f64`"),
      lines("std/copy.blood", /^@prelude pub trait std\./),
      lines("std/num.blood", /^pub fn std\.(?:[ui]\d+\.abs|f\d+\.(?:sqrt|abs))\(/),
      lines("std/vec.blood", /^pub fn std\.buf\.(new|len|push|get|set|pop|truncate|swap|slice|slice_mut|filled)</),
      lines("std/bits.blood", /^pub fn std\.u(8|16|32|64)\.(mul_hi|leading_zeros|trailing_zeros|popcount|swap_bytes|rotate_left|rotate_right)\(/),
      lines("std/num.blood", /^pub fn std\.[ui]\d+\.wrapping_(add|sub|mul)\(/),
      lines("std/num.blood", /^pub fn std\.[ui]\d+\.to_[ui]\d+\(/)
    ].join("\n"),
    text: adapter("decimal.blood") + lines("std/text.blood", /^pub fn std\.text\.(byte|len|concat|push|from_scalar)\(/),
    console: adapter("console.blood")
  };
  const files = Object.entries(library).map(([name, source]) =>
    `("${name}.blood", ${JSON.stringify(source)})`).join(",\n");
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
