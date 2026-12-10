// Local, side-effect-free checks of runner-installer-qa.ps1: it must parse, and it must refuse to run outside a
// GitHub-hosted runner without creating anything. The script itself is NOT executed here (it installs software).
// Run: node --test packaging/windows/tests/runner-installer-qa.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "runner-installer-qa.ps1");
const win = { skip: process.platform !== "win32" };
const ps = (args, env = {}) =>
  spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", ...args], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_ACTIONS: "", RUNNER_ENVIRONMENT: "", ...env },
  });

test("the QA script parses", win, () => {
  const out = ps(["-Command", `$e=$null;$t=$null;[void][System.Management.Automation.Language.Parser]::ParseFile('${SCRIPT}',[ref]$t,[ref]$e);if($e.Count){$e|%{$_.Message};exit 1}`]);
  assert.equal(out.status, 0, out.stdout + out.stderr);
});

test("it refuses on a computer that is not a GitHub-hosted runner, before touching anything", win, () => {
  const tmp = mkdtempSync(join(tmpdir(), "qa-guard-"));
  try {
    for (const env of [{}, { GITHUB_ACTIONS: "true" }, { RUNNER_ENVIRONMENT: "github-hosted" }, { GITHUB_ACTIONS: "true", RUNNER_ENVIRONMENT: "self-hosted" }, { GITHUB_ACTIONS: "true", RUNNER_ENVIRONMENT: "github-hosted", RUNNER_TEMP: "" }]) {
      const out = ps(["-File", SCRIPT, "-Iscc", "nope.exe", "-IconFile", "nope.ico"], { RUNNER_TEMP: tmp, ...env });
      assert.equal(out.status, 2, JSON.stringify(env));
      assert.match(out.stderr, /refused: .*GitHub-hosted runner/);
    }
    assert.deepEqual(readdirSync(tmp), [], "the guard created nothing in RUNNER_TEMP");
    assert.equal(existsSync(join(tmp, "installer-qa")), false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// Static properties of the script. They cannot prove it works (it was never run); they stop it from silently
// losing the safety and anti-false-pass properties the review asked for.
const text = readFileSync(SCRIPT, "utf8");
const code = text.split(/\r?\n/).filter((l) => !l.trim().startsWith("#")).join("\n");

test("it cleans up in a finally block: processes it started, PATH, registry keys, data it created, temp folder", () => {
  assert.match(code, /\bfinally\s*\{[\s\S]*Release \$p[\s\S]*Restore-PathState \$pathBackend \$origState[\s\S]*Remove-Item \$MarkerKey[\s\S]*Remove-Item \$UninstallKey[\s\S]*Remove-Item -LiteralPath \$data[\s\S]*Remove-Item -LiteralPath \$work/);
  assert.match(code, /if \(\$createdData\)/, "the data folder is removed only if the script created it");
});

test("it never kills by name, never touches network, WSL, services or the real data when it already exists", () => {
  assert.doesNotMatch(code, /Stop-Process|taskkill|Get-Process|Get-Service|Stop-Service|Restart-Computer|shutdown/i);
  assert.doesNotMatch(code, /\bwsl\b|netsh|Invoke-WebRequest|Invoke-RestMethod|curl|Set-Dns|New-NetFirewall|Add-NetRoute|route\s+add|tailscale/i);
  assert.match(code, /exit 3/, "it refuses when the data folder or the product's registry keys already exist");
  assert.match(code, /\$existing\[1\]/);
});

test("it has no hardcoded host path and takes the data folder from the OS, not from a literal", () => {
  assert.doesNotMatch(code, /(^|[^A-Za-z])[A-Za-z]:\\/m);
  assert.doesNotMatch(code, /\\Users\\|\/home\//);
  assert.match(code, /\[Environment\]::GetFolderPath\('ApplicationData'\)/);
});

test("exit codes follow Inno's documentation: 7 for a refused install, non-zero for a refused uninstall, never 8 (restart)", () => {
  assert.equal([...code.matchAll(/-eq 7\)/g)].length, 2);
  assert.doesNotMatch(code, /-eq 8\b/);
  assert.match(code, /\/NORESTART/);
  assert.match(code, /refused uninstall left every file/);
  assert.match(code, /\(\$code -ne 0\)/);
});

test("compiler output is kept and shown, and a failing compile or a duplicate setup exe stops the run", () => {
  assert.match(code, /\$out = & \$Iscc[\s\S]*2>&1/);
  assert.match(code, /ISCC \$v \(exit \$isccExit\)/);
  assert.match(code, /if \(\$isccExit -ne 0\) \{ throw/);
  assert.doesNotMatch(code, /\$Iscc[^\n]*\| Out-Null/);
});

test("it cannot report success from an incomplete run: the executed check count must equal the declared one", () => {
  const declared = Number(code.match(/\$ExpectedChecks = (\d+)/)[1]);
  const lines = code.split("\n");
  const helpers = [...code.matchAll(/^function ([A-Za-z-]+)\(.*\{\n([\s\S]*?)\n\}/gm)].filter((m) => /^\s+Check \(/m.test(m[2]));
  assert.deepEqual(helpers.map((m) => m[1]).sort(), ["Edited-PathScenario", "Original-PathScenario", "Preflight-Refusal"]);
  let expected = lines.filter((l) => /^\s+Check \(/.test(l)).length;
  for (const [, name, body] of helpers) {
    const inside = (body.match(/^\s+Check \(/gm) ?? []).length;
    const calls = lines.filter((l) => l.trim().startsWith(`${name} `)).length;
    assert.ok(calls > 0, `${name} is never called`);
    expected += inside * calls - inside;
  }
  assert.equal(declared, expected);
  assert.match(code, /\$script:checks -ne \$ExpectedChecks/);
});

test("scenarios synthesize REG_SZ, absent, REG_EXPAND_SZ with a variable, empty and trailing-semicolon originals, and a user edit", () => {
  for (const name of ["D: original PATH is REG_SZ", "E: original PATH is absent", "F: original PATH is REG_EXPAND_SZ with an unexpanded variable", "G: original PATH is an existing empty REG_SZ", "H: original PATH is REG_SZ with a trailing semicolon"]) {
    assert.ok(code.includes(`Original-PathScenario '${name}' `), name);
  }
  assert.ok(code.includes("Edited-PathScenario 'I: the user edits PATH after an install that created it'"));
  assert.match(code, /\$none = \[pscustomobject\]@\{ Exists = \$false; Kind = \$null; Value = \$null \}/);
  assert.match(code, /Original-PathScenario 'E: original PATH is absent' \$none \(St 'ExpandString' \$bin\)/, "absent: install creates REG_EXPAND_SZ without a leading ';'");
  assert.match(code, /Original-PathScenario 'D: original PATH is REG_SZ' \(St 'String' "\$one;\$two"\) \(St 'String' "\$one;\$two;\$bin"\)/, "REG_SZ stays REG_SZ");
  assert.match(code, /\(St 'ExpandString' "%SystemRoot%\\qa-one;\$two"\) \(St 'ExpandString' "%SystemRoot%\\qa-one;\$two;\$bin"\)/, "scenario F seeds the unexpanded %SystemRoot% in a REG_EXPAND_SZ original and expects it unchanged in the installed value");
  assert.doesNotMatch(code, /%SystemRoot%[^"\n]*\$env:|\[Environment\]::ExpandEnvironmentVariables|Invoke-Expression|\$\(\$env:SystemRoot\)\\qa/, "the %SystemRoot% text is a literal, never expanded");
  for (const helper of ["Original-PathScenario", "Edited-PathScenario"]) {
    const body = code.match(new RegExp(`function ${helper}[\\s\\S]*?\\n\\}`))[0];
    assert.match(body, /Restore-PathState \$pathBackend \$synthetic/, "the synthetic original is applied through the exact restore");
    assert.match(body, /Check \(Test-PathStateEqual \(CurPath\) \$synthetic\) "\$\{name\}: the synthetic original PATH is really in place[^"]*"/, "precondition: it was applied");
    assert.match(body, /Check \(Test-PathStateEqual \$installed \$expectedInstalled\) "\$\{name\}: install left exactly the expected PATH \(existence, type, value\)/);
    assert.match(
      body,
      /Check \(Test-PathStateEqual \$now \$synthetic\) "\$\{name\}: uninstall restored the original PATH exactly[^"]*original \$\(Format-PathState \$synthetic\), now \$\(Format-PathState \$now\)"|Check \(Test-PathStateEqual \$now \$expectedFinal\) "\$\{name\}: uninstall removed only the installer's entry, exactly[^"]*expected \$\(Format-PathState \$expectedFinal\), now \$\(Format-PathState \$now\)"/,
    );
    assert.doesNotMatch(body, /-or|waiv|known|skip/i, "no condition can excuse a mismatch");
  }
});

test("the PATH scenarios use exact snapshots: existence, type and raw value, restored the same way", () => {
  assert.match(code, /\. \(Join-Path \$here 'path-state\.ps1'\)/);
  assert.match(code, /\$origState = Get-PathState \$pathBackend/);
  assert.match(code, /Test-PathStateEqual \(CurPath\) \$presetState/, "scenario A: the preexisting entry is compared by existence, type and value");
  assert.match(code, /Check \(Test-PathStateEqual \$now \$origState\) "B: uninstall restored the original PATH exactly \(existence, type, value\): original \$\(Format-PathState \$origState\), now \$\(Format-PathState \$now\)"/);
  assert.doesNotMatch(code, /BackToOriginal|\bNote\b|NOTE/, "a preservation mismatch is a failure, never a note");
  // B and C compute the expected state from the original (absent/empty: just the entry, no leading ';'; type kept).
  assert.match(code, /\$expectedB = Get-ExpectedInstalledState \$origState \$bin/);
  assert.match(code, /Check \(Test-PathStateEqual \$installedB \$expectedB\) "B: install left exactly the expected PATH \(existence, type, value\): expected \$\(Format-PathState \$expectedB\), now \$\(Format-PathState \$installedB\)"/);
  assert.match(code, /\$installedC = CurPath[\s\S]*Check \(Test-PathStateEqual \$installedC \$expectedB\) "C: install left exactly/);
  const c = code.slice(code.indexOf('c-install.log'), code.indexOf("$none = [pscustomobject]"));
  assert.ok(c.length > 200 && c.includes("c-uninstall.log"), "scenario C was found");
  assert.match(c, /\$dup = Add-UserEntry \$installedC \$bin[\s\S]*& \$pathBackend\.Write \$dup\.Value \$dup\.Kind/, "the user's later duplicate keeps the type PATH has");
  assert.doesNotMatch(c, /SetRawPath|RegistryValueKind\]::ExpandString/, "scenario C never forces REG_EXPAND_SZ");
  assert.match(c, /Check \(Test-PathStateEqual \$now \$expectedB\)/, "after uninstall only the later duplicate remains, i.e. the installed state");
  assert.doesNotMatch(code, /"\$origPath;\$bin"/, "no expectation hardcodes a leading ';' for an absent or empty original");
  assert.equal([...code.matchAll(/\bSetRawPath\b/g)].length, 2, "SetRawPath exists only for scenario A's preset (definition + one call)");
  assert.equal([...code.matchAll(/Restore-PathState \$pathBackend \$origState/g)].length, 3, "scenario B, scenario C and the finally block");
  assert.match(code, /if \(-not \(Test-PathStateEqual \(CurPath\) \$origState\)\) \{ \[void\]\$failures\.Add/, "a PATH that is not restored exactly fails the run");
  assert.doesNotMatch(code, /RegistryValueKind\]::ExpandString\)\s*\}\s*\n.*SetRawPath \$origPath/);
  assert.doesNotMatch(code, /SetRawPath \$origPath/, "the original PATH is never restored through the always-REG_EXPAND_SZ setter");
  assert.match(code, /\$bin\.ToUpper\(\)/, "the preexisting entry differs in case, as a user could have typed it");
});

test("the registry is only reached after the runner guard", () => {
  const guard = text.indexOf("exit 2");
  assert.ok(guard > 0);
  for (const marker of [". (Join-Path $here 'path-state.ps1')", "New-RegistryPathBackend", "Get-PathState"]) {
    assert.ok(text.indexOf(marker) > guard, `${marker} comes before the guard`);
  }
});

test("no variable shadows a parameter: PowerShell names ignore case ($iscc would overwrite -Iscc)", () => {
  const code = readFileSync(SCRIPT, "utf8").split(/\r?\n/).map((line) => line.replace(/#.*$/, "")).join("\n");
  const params = [...code.matchAll(/\[(?:string|switch|bool|int)\]\s*\$(\w+)/gi)].map((m) => m[1].toLowerCase());
  assert.ok(params.includes("iscc"), "the -Iscc parameter was not found");
  for (const name of new Set(params)) {
    const assigned = [...code.matchAll(new RegExp(`^\\s*\\$${name}\\s*=`, "gim"))];
    assert.equal(assigned.length, 0, `a parameter named $${name} is reassigned (case-insensitively) in runner-installer-qa.ps1`);
  }
});
