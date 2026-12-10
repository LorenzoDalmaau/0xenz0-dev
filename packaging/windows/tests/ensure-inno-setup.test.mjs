// Local, side-effect-free checks of ensure-inno-setup.ps1: it must parse and refuse to do anything outside a
// GitHub-hosted runner. The script itself is NOT run for real here (it downloads and installs software).
// Run: node --test packaging/windows/tests/ensure-inno-setup.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "ensure-inno-setup.ps1");
const win = { skip: process.platform !== "win32" };
const ps = (args, env = {}) =>
  spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", ...args], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_ACTIONS: "", RUNNER_ENVIRONMENT: "", ...env },
  });

test("the script parses", win, () => {
  const out = ps(["-Command", `$e=$null;$t=$null;[void][System.Management.Automation.Language.Parser]::ParseFile('${SCRIPT}',[ref]$t,[ref]$e);if($e.Count){$e|%{$_.Message};exit 1}`]);
  assert.equal(out.status, 0, out.stdout + out.stderr);
});

test("it refuses outside a GitHub-hosted runner, before downloading or creating anything", win, () => {
  const tmp = mkdtempSync(join(tmpdir(), "inno-guard-"));
  try {
    for (const env of [{}, { GITHUB_ACTIONS: "true" }, { RUNNER_ENVIRONMENT: "github-hosted" }, { GITHUB_ACTIONS: "true", RUNNER_ENVIRONMENT: "self-hosted" }, { GITHUB_ACTIONS: "true", RUNNER_ENVIRONMENT: "github-hosted", RUNNER_TEMP: "" }]) {
      const out = ps(["-File", SCRIPT, "-Version", "6.7.4", "-Sha256", "0".repeat(64)], { RUNNER_TEMP: tmp, ...env });
      assert.equal(out.status, 2, JSON.stringify(env));
      assert.match(out.stderr, /refused: .*GitHub-hosted runner/);
    }
    assert.deepEqual(readdirSync(tmp), []);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("the guard comes first and the download is hash-checked and fails closed before it is run", () => {
  const code = readFileSync(SCRIPT, "utf8").split(/\r?\n/).filter((l) => !l.trim().startsWith("#")).join("\n");
  const at = (re) => code.search(re);
  assert.ok(at(/GITHUB_ACTIONS -ne 'true'/) >= 0 && at(/GITHUB_ACTIONS -ne 'true'/) < at(/Invoke-WebRequest/));
  assert.ok(at(/Invoke-WebRequest/) < at(/Get-FileHash/) && at(/Get-FileHash/) < at(/throw "SHA-256 mismatch/) && at(/throw "SHA-256 mismatch/) < at(/Start-Process/));
  assert.match(code, /if \(\$version -lt \$min\) \{ throw/);
  assert.doesNotMatch(code, /\b(choco|winget|scoop|msiexec)\b|Set-ExecutionPolicy|Add-MpPreference|netsh|Set-NetFirewall/i);
});
