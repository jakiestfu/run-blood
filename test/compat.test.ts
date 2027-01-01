import assert from "node:assert/strict";
import { test } from "node:test";
import { comparison, compilerPins, toolchain } from "../scripts/compat.ts";
import { pinned } from "../packages/run-blood/scripts/upstream.ts";

test("track compiler and Web independently without duplicate builds", () => {
  const blood = { ...pinned.blood, version: "1.2.3", revision: "a".repeat(40) };
  const web = { ...pinned.web, toolchain: "1.2.3", revision: "b".repeat(40) };
  assert.equal(comparison(pinned, pinned).length, 1);
  for (const pins of [{ ...pinned, blood }, { ...pinned, web }]) {
    const rows = comparison(pinned, pins);
    assert.deepEqual(rows.map(row => row.name), ["baseline", "candidate"]);
    assert.equal(rows[1].matched, false);
  }
  const rows = comparison(pinned, { blood, web });
  assert.deepEqual(rows.map(row => row.matched), [true, false, false, true]);
  assert.deepEqual(rows.map(row => row.pins), [
    pinned, { ...pinned, blood }, { ...pinned, web }, { blood, web }
  ]);
});

test("use the declared toolchain and require digests for every supported Blood binary", () => {
  assert.equal(toolchain('// Blood 9.9.9\nWorkspace {\n toolchain: "1.2.3"\n}'), "1.2.3");
  assert.throws(() => toolchain("// Blood 1.2.3"), /required compiler/);
  const assets = Object.keys(pinned.blood.binaries).map(host =>
    ({ name: `blood-1.2.3-${host}.tar.gz`, digest: "sha256:" + "1".repeat(64) }));
  const release = { tag_name: "v1.2.3", assets };
  assert.equal(compilerPins(release).version, "1.2.3");
  assert.throws(() => compilerPins({ ...release, tag_name: "v1.2.3-rc" }), /stable/);
  assets.pop();
  assert.throws(() => compilerPins(release), /SHA-256/);
});
