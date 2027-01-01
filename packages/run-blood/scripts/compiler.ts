import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export function compile(work: string, blood: string, sdk: string) {
  const read = (file: string) => readFileSync(resolve(work, file), "utf8");
  const write = (file: string, text: string) => writeFileSync(resolve(work, file), text);
  const adapter = (file: string) => readFileSync("compiler/" + file, "utf8");

  write("workspace.blood", 'Workspace { members: ["std", "compiler", "pkg/**", "web", "counter", "sample"] }\n');
  write("web/package.blood", 'Package { name: "web", src: ".", caps: [], deps: [Dep { name: "motion" }] }\n');
  copyFileSync("compiler/workspace.blood", resolve(work, "compiler/check/script.blood"));
  copyFileSync("compiler/diagnostics.blood", resolve(work, "compiler/diag/script.blood"));
  copyFileSync("compiler/stdlib.blood", resolve(work, "compiler/drive/script_std.blood"));
  copyFileSync("compiler/main.blood", resolve(work, "compiler/drive/script.blood"));
  const linker = resolve(work, "link.sh");
  writeFileSync(linker, '#!/bin/sh\nexec "$WASM_LD" --allow-undefined --strip-all -z stack-size=16777216 --max-memory=805306368 "$@"\n', { mode: 0o755 });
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
