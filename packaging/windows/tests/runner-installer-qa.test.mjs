// Local, side-effect-free checks of runner-installer-qa.ps1: it must parse, and it must refuse to run outside a
// GitHub-hosted runner without creating anything. The script itself is NOT executed here (it installs software).
// Run: node --test packaging/windows/tests/runner-installer-qa.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  assert.equal([...code.matchAll(/-eq 7\)/g)].length, 3, "app running, server running, and an open session");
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

// ---- the stand-in executable, the session/recovery scenarios and the diagnostics ----
const standInSource = text.match(/\$standInSource = @'\r?\n([\s\S]*?)\r?\n'@/)?.[1];

test("the stand-in replaces the powershell.exe copies: compiled once with Windows PowerShell 5.1, copied to both names", () => {
  assert.ok(standInSource, "the C# source is a here-string in the script");
  assert.doesNotMatch(code, /Copy-Item -LiteralPath \$ps\b|\$ps = Join-Path/);
  assert.match(code, /\$winPs = Join-Path \$env:SystemRoot 'System32\\WindowsPowerShell\\v1\.0\\powershell\.exe'/, "powershell.exe is called explicitly: the script may run under pwsh 7");
  assert.match(code, /& \$winPs -NoProfile -NonInteractive -Command "Add-Type -TypeDefinition[^"]*-OutputType ConsoleApplication -OutputAssembly '\$standInExe'"/);
  assert.match(code, /if \(\$compileExit -ne 0 -or -not \(Test-Path -LiteralPath \$standInExe\)\) \{ throw/, "a failed compile stops the run");
  assert.equal([...code.matchAll(/Add-Type /g)].length, 1, "compiled once");
  assert.match(code, /Copy-Item -LiteralPath \$standInExe -Destination \$t/);
  assert.match(code, /if \(\$v -eq 'v2'\) \{ \[IO\.File\]::AppendAllText\(\$t, 'x'\) \}/, "v2 still differs from v1 by one appended byte");
});

test("Hold starts the stand-in without arguments, which makes it sleep", () => {
  const hold = code.match(/function Hold\(\$exe\) \{[\s\S]*?\n\}/)[0];
  assert.match(hold, /Start-Process -FilePath \$exe -PassThru -WindowStyle Hidden/);
  assert.doesNotMatch(hold, /ArgumentList|Start-Sleep 600|-NoProfile/);
  assert.match(standInSource, /Thread\.Sleep\(600000\)/);
});

test("Install and Unins print the last 40 lines of Setup's log whenever the exit code is non-zero", () => {
  const show = code.match(/function Show-SetupLog[\s\S]*?\n\}/)[0];
  assert.match(show, /if \(\$setupExit -eq 0 -and -not \$Always\) \{ return \}/);
  assert.match(show, /Write-Host "--- Setup log tail \(last 40 lines of \$log\), exit code \$setupExit ---"/);
  assert.match(show, /Get-Content -LiteralPath \$log -Tail 40/);
  assert.match(show, /Setup wrote no log file/);
  assert.doesNotMatch(show, /^\s*"/m, "it prints with Write-Host only, so Install and Unins still return just the exit code");
  for (const fn of ["Install", "Unins"]) {
    const body = code.match(new RegExp(`function ${fn}\\(.*?\\{[\\s\\S]*?\\n\\}`))[0];
    assert.match(body, /Show-SetupLog \$log \$exitCode/, fn);
    assert.match(body, /\$exitCode\s*\n\}$/, `${fn} returns the exit code last`);
  }
});

test("an open session must refuse the upgrade (exit 7), change nothing, and the same upgrade then succeeds", () => {
  const a = code.slice(code.indexOf("standin-sessions.txt'"), code.indexOf("A: uninstall with the app running"));
  assert.match(a, /Set-Content -LiteralPath \$sessionsFile/);
  assert.match(a, /Check \(\(\(\(& \$srvExe status\) -join ' '\) -match '\^running; endpoint '\) -and/, "precondition: the stand-in reports the session");
  assert.match(a, /\$code = Install \$setup\.v2 "\$work\\a-upgrade-sessions\.log" -ShowLog\n\s+Check \(\$code -eq 7\)/);
  assert.match(a, /Check \(\(\(Hash \$appExe\) -eq \$v1\.app\) -and \(\(Hash \$srvExe\) -eq \$v1\.srv\)\) 'A: the session refusal replaced neither exe'/);
  assert.match(a, /Check \(DataIntact\) 'A: data folder identical after the session refusal'/);
  const removeAt = a.indexOf("Remove-Item -LiteralPath $sessionsFile");
  assert.ok(removeAt > a.indexOf("session refusal") && removeAt < a.indexOf("a-upgrade.log"), "the file is removed before the successful upgrade");
  assert.match(a, /Check \(\(Install \$setup\.v2 "\$work\\a-upgrade\.log"\) -eq 0\) 'A: upgrade succeeds once nothing runs'/);
  assert.match(a, /Check \(\(\(Hash \$appExe\) -ne \$v1\.app\) -and \(\(Hash \$srvExe\) -ne \$v1\.srv\)\) 'A: both exes were replaced'/);
});

test("recovery evidence: previous holds the v1 pair, copying it back restores v1 with data intact, then v2 installs again", () => {
  const r = code.slice(code.indexOf("$prevApp = "), code.indexOf("A: uninstall with the app running") );
  assert.match(r, /\$prevApp = Join-Path \$app 'previous\\0xenz0-dev-shell\.exe'/);
  assert.match(r, /\$prevSrv = Join-Path \$app 'previous\\gentle-shell-server\.exe'/);
  assert.match(r, /\(Hash \$prevApp\) -eq \$v1\.app\) -and \(\(Hash \$prevSrv\) -eq \$v1\.srv\)\) 'A: \{app\}\\previous holds the v1 pair, byte for byte'/);
  assert.match(r, /Copy-Item -LiteralPath \$prevApp -Destination \$appExe -Force\n\s+Copy-Item -LiteralPath \$prevSrv -Destination \$srvExe -Force/);
  assert.match(r, /'A: manual recovery from \{app\}\\previous put the v1 pair back'/);
  assert.match(r, /Check \(DataIntact\) 'A: data folder identical after the manual recovery'/);
  assert.match(r, /Check \(\(Install \$setup\.v2 "\$work\\a-upgrade-again\.log"\) -eq 0\) 'A: upgrade to v2 again after the recovery succeeds'/);
  assert.match(r, /'A: the installed pair is v2 again'/);
});

test("cleanup kills only what the script started, waits, and retries the folder deletes", () => {
  const fin = code.slice(code.indexOf("finally {"));
  assert.match(fin, /foreach \(\$p in \$started\) \{ Release \$p \}\n\s+Start-Sleep -Seconds 2/);
  assert.equal([...fin.matchAll(/for \(\$i = 0; \$i -lt 5 -and \(Test-Path -LiteralPath \$(data|work)\)/g)].length, 2, "data (if created) and work are retried");
  assert.match(fin, /Remove-Item -LiteralPath \$work -Recurse -Force/);
  assert.match(fin, /could not remove \$work/);
});

// The stand-in's real behaviour, compiled here with Windows PowerShell 5.1 into a temp folder. Compiling and running a
// 20-line console program is the only thing executed; no installer, no Setup, no server.
test("the stand-in behaves as specified: status, list --json, a session file, anything else sleeps", win, () => {
  const dir = mkdtempSync(join(tmpdir(), "standin-"));
  try {
    const cs = join(dir, "standin.cs");
    const exe = join(dir, "standin.exe");
    writeFileSync(cs, standInSource);
    const compile = ps(["-Command", `Add-Type -TypeDefinition ([IO.File]::ReadAllText('${cs}')) -OutputType ConsoleApplication -OutputAssembly '${exe}'`]);
    assert.equal(compile.status, 0, compile.stdout + compile.stderr);
    const run = (args, timeout = 20000) => spawnSync(exe, args, { encoding: "utf8", timeout });
    let r = run(["status"]);
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim(), "not running (stand-in)");
    r = run(["list", "--json"]);
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim(), "[]");
    writeFileSync(join(dir, "standin-sessions.txt"), "x");
    r = run(["status"]);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /^running; endpoint stand-in; 1 session\(s\)\r?\n {2}\S/);
    r = run(["list", "--json"]);
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim(), '[{"id":"s1"}]');
    for (const args of [[], ["serve"], ["status", "x"], ["list"]]) {
      r = run(args, 1500);
      assert.ok(r.error && /ETIMEDOUT/.test(r.error.code), `${JSON.stringify(args)} must keep running (sleep), got status ${r.status}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
