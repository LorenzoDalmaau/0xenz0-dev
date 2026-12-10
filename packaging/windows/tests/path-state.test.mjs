// Runs path-state.cases.ps1: PowerShell logic against an in-memory fake, no registry access. Windows only.
// Run: node --test packaging/windows/tests/path-state.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CASES = join(HERE, "path-state.cases.ps1");

const win = { skip: process.platform !== "win32" };
const runCases = (cases) => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", cases], { encoding: "utf8" });

/** Runs the cases against a copy of path-state.ps1 with `from` replaced by `to`; returns the FAIL lines. */
function mutantFailures(from, to) {
  const dir = mkdtempSync(join(tmpdir(), "path-state-mutant-"));
  try {
    const lib = readFileSync(join(HERE, "path-state.ps1"), "utf8");
    assert.ok(lib.includes(from), `path-state.ps1 no longer contains ${JSON.stringify(from)}`);
    writeFileSync(join(dir, "path-state.ps1"), lib.replace(from, to));
    copyFileSync(CASES, join(dir, "path-state.cases.ps1"));
    return runCases(join(dir, "path-state.cases.ps1")).stdout.split(/\r?\n/).filter((l) => l.startsWith("FAIL "));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a restore that always writes REG_EXPAND_SZ or never deletes is caught (the reported regression)", win, () => {
  const failed = mutantFailures("if ($state.Exists) { & $backend.Write $state.Value $state.Kind } else { & $backend.Delete }", '& $backend.Write $state.Value "ExpandString"');
  assert.ok(failed.some((l) => /REG_SZ/.test(l)), failed.join("\n"));
  assert.ok(failed.some((l) => /absent/.test(l)), failed.join("\n"));
});

test("an equality that ignores the type, the case, or absent-vs-empty is caught", win, () => {
  assert.ok(mutantFailures("($a.Kind -ceq $b.Kind) -and ", "").some((l) => /different type/.test(l)));
  assert.ok(mutantFailures("-ceq $b.Value", "-eq $b.Value").some((l) => /different case/.test(l)));
  assert.ok(mutantFailures("[bool]$a.Exists -ne [bool]$b.Exists", "$false").some((l) => /absent is not an empty/.test(l)));
});

test("PATH state snapshot/restore keeps existence, type and value exactly (fake backend)", win, () => {
  const out = runCases(CASES);
  const lines = out.stdout.split(/\r?\n/).filter(Boolean);
  const failed = lines.filter((l) => !l.startsWith("PASS "));
  assert.deepEqual(failed, [], out.stderr);
  assert.equal(lines.length, 13, "every case ran");
});
