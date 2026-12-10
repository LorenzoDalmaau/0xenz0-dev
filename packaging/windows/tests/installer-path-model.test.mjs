// Runs installer-path-model.cases.ps1 (in-memory model, no registry). Windows only.
// Run: node --test packaging/windows/tests/installer-path-model.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const CASES = join(dirname(fileURLToPath(import.meta.url)), "installer-path-model.cases.ps1");
const run = (...extra) =>
  spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", CASES, ...extra], { encoding: "utf8" });
const win = { skip: process.platform !== "win32" };

test("the intended algorithm preserves PATH existence, type, value and later user edits (model)", win, () => {
  const out = run();
  const lines = out.stdout.split(/\r?\n/).filter(Boolean);
  assert.deepEqual(lines.filter((l) => !l.startsWith("PASS ")), [], out.stderr);
  assert.equal(lines.length, 26);
});

test("the previous installer behaviour (always REG_EXPAND_SZ, {olddata}) fails exactly where the defect was reported", win, () => {
  const failed = run("-Legacy").stdout.split(/\r?\n/).filter((l) => l.startsWith("FAIL "));
  for (const expected of ["REG_SZ round-trips", "existing empty REG_SZ", "absent stays absent", "a non-string PATH value"]) {
    assert.ok(failed.some((l) => l.includes(expected)), `legacy should fail: ${expected}\n${failed.join("\n")}`);
  }
});
