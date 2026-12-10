# Installer QA for a GitHub-hosted Windows runner ONLY (a disposable VM). It installs, upgrades and uninstalls the
# real installer and starts processes, so it refuses to do anything unless GITHUB_ACTIONS=true and
# RUNNER_ENVIRONMENT=github-hosted and RUNNER_TEMP is set. Never run it on a person's computer.
#
# STATUS: it only ever runs on a hosted runner (installing on the author's host is forbidden). Locally only its guard,
# syntax, the stand-in's behaviour and static properties are tested (runner-installer-qa.test.mjs). Only a runner run
# proves the installer works.
#
# Exit codes of this script: 0 all checks passed; 1 a check failed or the script crashed; 2 refused (not a runner);
# 3 refused because the runner already holds state this QA would touch (a previous install, the data folder, ...).
# Inno Setup exit codes used (https://jrsoftware.org/ishelp/topic_setupexitcodes.htm): 0 success; 7 = "The Preparing to
# Install stage determined that Setup cannot proceed" = what PrepareToInstall returning an error gives (8 would mean a
# restart is needed, which must NOT happen). The uninstaller documents only "any non-zero exit code" for a run that
# did not complete (topic_uninstexitcodes), so its refusal is checked as non-zero PLUS nothing changed on disk.
#
# PATH: snapshot and restore keep existence, REG_SZ vs REG_EXPAND_SZ and the raw value (path-state.ps1). Scenario B
# and the synthesized scenarios D-I FAIL unless install leaves the expected PATH and uninstall gives back the exact
# original existence, type and value (REG_SZ, absent, unexpanded %VAR%, empty, trailing ';', a later user edit).
# Nothing is waived. Whatever happens, the exact original is restored afterwards.
#
# Isolation: the user data folder is the real default one, [Environment]::GetFolderPath('ApplicationData')\0xenz0-dev-shell
# (the folder the app and Inno's {userappdata} resolve; the APPDATA variable is not what Inno reads, so overriding it
# would not test the real path). The script REFUSES (3) if that folder, the product's uninstall key or its HKCU
# marker key already exist, creates the folder itself, and removes only what it created. The product exes are
# stand-ins: ONE tiny console exe (C# in $standInSource, compiled once with Windows PowerShell 5.1) copied to both
# names. It answers Setup's read-only session check the way the real server does: `status` -> `not running ...`,
# `list --json` -> `[]`, or, when standin-sessions.txt sits next to it, `running; endpoint ...` and one session.
# Any other arguments (or none) make it sleep for ten minutes, which is how a running app or server is simulated.
# Everything else lives in a fresh folder under RUNNER_TEMP.
param(
  [Parameter(Mandatory)][string]$Iscc,
  [Parameter(Mandatory)][string]$IconFile,
  [string]$Installer = ''
)
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or -not $env:RUNNER_TEMP) {
  [Console]::Error.WriteLine('refused: this script installs software and only runs on a GitHub-hosted runner')
  exit 2
}
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $here 'path-state.ps1')
if (-not $Installer) { $Installer = Join-Path $here '..\installer.iss' }

# Number of Check calls a complete run makes. A run that ends with fewer (or more) did not test what it claims.
$ExpectedChecks = 88
$AppId = '{0CC41F5A-4A0F-426C-AACC-A19FD99CBED9}'
$UninstallKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\${AppId}_is1"
$MarkerKey = 'HKCU:\Software\0xenz0-dev'
$data = Join-Path ([Environment]::GetFolderPath('ApplicationData')) '0xenz0-dev-shell'
foreach ($existing in @(@($data, (Test-Path $data)), @($UninstallKey, (Test-Path $UninstallKey)), @($MarkerKey, (Test-Path $MarkerKey)))) {
  if ($existing[1]) { [Console]::Error.WriteLine("refused: already exists on this runner: $($existing[0])"); exit 3 }
}

$work = Join-Path $env:RUNNER_TEMP ('installer-qa-' + [guid]::NewGuid())
$app = Join-Path $work 'app'
$bin = Join-Path $app 'bin'
$appExe = Join-Path $app '0xenz0-dev-shell.exe'
$srvExe = Join-Path $app 'gentle-shell-server.exe'
$started = New-Object System.Collections.ArrayList
$failures = New-Object System.Collections.ArrayList
$script:checks = 0
$createdData = $false

function Check([bool]$ok, [string]$what) {
  $script:checks++
  if ($ok) { "ok: $what" } else { [void]$failures.Add($what); "FAIL: $what" }
}
function Hash($p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash }
function TreeHash($dir) {
  (Get-ChildItem -LiteralPath $dir -Recurse -Force | Sort-Object FullName | ForEach-Object {
    $rel = $_.FullName.Substring($dir.Length)
    if ($_.PSIsContainer) { "D $rel" } else { "F $rel $(Hash $_.FullName)" }
  }) -join "`n"
}
# PATH is snapshotted and restored by existence + type + raw value (path-state.ps1, tested against an in-memory fake).
$pathBackend = New-RegistryPathBackend
function CurPath { Get-PathState $pathBackend }
function RawPath { Get-PathValue (CurPath) }
# Scenario setup only: the installer itself writes REG_EXPAND_SZ, so scenarios that mimic a user edit do too.
function SetRawPath([string]$value) { & $pathBackend.Write $value 'ExpandString' }
function Run([string]$exe, [string[]]$arguments) {
  $proc = Start-Process -FilePath $exe -ArgumentList $arguments -PassThru
  if (-not $proc.WaitForExit(240000)) { try { $proc.Kill() } catch {}; throw "timed out (a dialog may be waiting): $exe" }
  $proc.ExitCode
}
function Silent { @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') }
# Setup's own reason for a non-zero exit: the last lines of its /LOG file (Write-Host, so the function still returns only the exit code).
function Show-SetupLog([string]$log, [int]$setupExit, [switch]$Always) {
  if ($setupExit -eq 0 -and -not $Always) { return }
  Write-Host "--- Setup log tail (last 40 lines of $log), exit code $setupExit ---"
  if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 40 | ForEach-Object { Write-Host "  $_" } }
  else { Write-Host '  (Setup wrote no log file)' }
  Write-Host '--- end of Setup log ---'
}
function Install($exe, $log, [switch]$ShowLog) {
  $exitCode = Run $exe ((Silent) + @("/DIR=`"$app`"", "/LOG=`"$log`""))
  Show-SetupLog $log $exitCode -Always:$ShowLog
  $exitCode
}
function Unins($log) {
  $found = @(Get-ChildItem -LiteralPath $app -Filter 'unins*.exe' -ErrorAction SilentlyContinue)
  if ($found.Count -ne 1) { throw "expected exactly one uninstaller in $app, found $($found.Count)" }
  $exitCode = Run $found[0].FullName ((Silent) + @("/LOG=`"$log`""))
  Show-SetupLog $log $exitCode
  $exitCode
}
function Hold($exe) {
  # The stand-in sleeps when started without arguments: that is a running app or server.
  $p = Start-Process -FilePath $exe -PassThru -WindowStyle Hidden
  [void]$started.Add($p)
  Start-Sleep -Seconds 2
  $p
}
function Release($p) { try { if (-not $p.HasExited) { $p.Kill() }; [void]$p.WaitForExit(15000) } catch {} }
function Locked($exe) {
  # Same idea as the installer's probe: exclusive write open of the existing file.
  try { $f = [IO.File]::Open($exe, 'Open', 'Write', 'None'); $f.Close(); $false } catch [IO.IOException], [UnauthorizedAccessException] { $true }
}
function Marker { Test-Path $MarkerKey }
function DataIntact { (Test-Path -LiteralPath $data) -and ((TreeHash $data) -eq $dataSnapshot) }
function Preflight-Refusal($p, $v1Pair, $what) {
  Check (-not $p.HasExited) "${what}: the running process was not terminated"
  Check (((Hash $appExe) -eq $v1Pair.app) -and ((Hash $srvExe) -eq $v1Pair.srv)) "${what}: neither exe was replaced"
  Check (DataIntact) "${what}: data folder identical"
}

# Scenarios D-I: the runner's own PATH may happen to be REG_EXPAND_SZ, which would hide the installer's type and
# existence handling, so the original is SYNTHESIZED here (REG_SZ, absent, unexpanded variable, empty, trailing ';')
# through the exact restore. Install must leave exactly the expected state and uninstall must give back the exact
# original existence, type and raw value; nothing excuses a mismatch.
function Original-PathScenario([string]$name, $synthetic, $expectedInstalled) {
  $id = $name.Substring(0, 1)
  Restore-PathState $pathBackend $synthetic
  Check (Test-PathStateEqual (CurPath) $synthetic) "${name}: the synthetic original PATH is really in place: $(Format-PathState $synthetic)"
  Check ((Install $setup.v1 "$work\$id-install.log") -eq 0) "${name}: v1 installs silently (exit 0)"
  $installed = CurPath
  Check (Test-PathStateEqual $installed $expectedInstalled) "${name}: install left exactly the expected PATH (existence, type, value): expected $(Format-PathState $expectedInstalled), now $(Format-PathState $installed)"
  Check ((Unins "$work\$id-uninstall.log") -eq 0) "${name}: uninstall succeeds (exit 0)"
  $now = CurPath
  Check (Test-PathStateEqual $now $synthetic) "${name}: uninstall restored the original PATH exactly (existence, type, value): original $(Format-PathState $synthetic), now $(Format-PathState $now)"
  Check (DataIntact) "${name}: data folder identical after uninstall"
}
# The user appends an entry after the install; uninstall must keep it and remove only the installer's entry.
function Edited-PathScenario([string]$name, $synthetic, $expectedInstalled, [string]$userEntry, $expectedFinal) {
  $id = $name.Substring(0, 1)
  Restore-PathState $pathBackend $synthetic
  Check (Test-PathStateEqual (CurPath) $synthetic) "${name}: the synthetic original PATH is really in place: $(Format-PathState $synthetic)"
  Check ((Install $setup.v1 "$work\$id-install.log") -eq 0) "${name}: v1 installs silently (exit 0)"
  $installed = CurPath
  Check (Test-PathStateEqual $installed $expectedInstalled) "${name}: install left exactly the expected PATH (existence, type, value): expected $(Format-PathState $expectedInstalled), now $(Format-PathState $installed)"
  & $pathBackend.Write ($installed.Value + ';' + $userEntry) $installed.Kind
  Check ((Unins "$work\$id-uninstall.log") -eq 0) "${name}: uninstall succeeds (exit 0)"
  $now = CurPath
  Check (Test-PathStateEqual $now $expectedFinal) "${name}: uninstall removed only the installer's entry, exactly (existence, type, value): expected $(Format-PathState $expectedFinal), now $(Format-PathState $now)"
  Check (DataIntact) "${name}: data folder identical after uninstall"
}
# The one stand-in exe (see the header). Kept free of anything but the three behaviours the installer QA needs.
$standInSource = @'
using System;
using System.IO;
using System.Reflection;
using System.Threading;
public static class StandIn
{
    public static int Main(string[] args)
    {
        string dir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        bool sessions = File.Exists(Path.Combine(dir, "standin-sessions.txt"));
        if (args.Length == 1 && args[0] == "status")
        {
            if (sessions)
            {
                Console.WriteLine("running; endpoint stand-in; 1 session(s)");
                Console.WriteLine("  s1 stand-in session");
            }
            else Console.WriteLine("not running (stand-in)");
            return 0;
        }
        if (args.Length == 2 && args[0] == "list" && args[1] == "--json")
        {
            Console.WriteLine(sessions ? "[{\"id\":\"s1\"}]" : "[]");
            return 0;
        }
        Thread.Sleep(600000);
        return 0;
    }
}
'@
function St($kind, $value) { [pscustomobject]@{ Exists = $true; Kind = $kind; Value = $value } }
$origState = Get-PathState $pathBackend
$origPath = Get-PathValue $origState
$crashed = $false
try {
  New-Item -ItemType Directory -Force $work | Out-Null
  # --- build two versions with the real script; the compiler output is kept and shown ---
  # --- the stand-in: compiled once with Windows PowerShell 5.1 (this script may itself run under pwsh 7) ---
  $winPs = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $standInDir = Join-Path $work 'standin'
  New-Item -ItemType Directory -Force $standInDir | Out-Null
  $standInCs = Join-Path $standInDir 'standin.cs'
  $standInExe = Join-Path $standInDir 'standin.exe'
  [IO.File]::WriteAllText($standInCs, $standInSource)
  $compile = & $winPs -NoProfile -NonInteractive -Command "Add-Type -TypeDefinition ([IO.File]::ReadAllText('$standInCs')) -OutputType ConsoleApplication -OutputAssembly '$standInExe'" 2>&1
  $compileExit = $LASTEXITCODE
  "--- stand-in compile (exit $compileExit) ---"; $compile | ForEach-Object { "$_" }
  if ($compileExit -ne 0 -or -not (Test-Path -LiteralPath $standInExe)) { throw 'the stand-in executable could not be compiled' }
  $setup = @{}
  foreach ($v in 'v1', 'v2') {
    New-Item -ItemType Directory -Force (Join-Path $work $v) | Out-Null
    foreach ($n in '0xenz0-dev-shell.exe', 'gentle-shell-server.exe') {
      $t = Join-Path $work "$v\$n"
      Copy-Item -LiteralPath $standInExe -Destination $t
      if ($v -eq 'v2') { [IO.File]::AppendAllText($t, 'x') }
    }
    $out = & $Iscc "/DAppVersion=$($v.Substring(1)).0.0" "/DSourceExe=$work\$v\0xenz0-dev-shell.exe" "/DServerExe=$work\$v\gentle-shell-server.exe" "/DOutputDir=$work\out$v" "/DIconFile=$IconFile" $Installer 2>&1
    # Not `$iscc`: PowerShell variables ignore case, so that would overwrite the -Iscc parameter (the compiler's path).
    $isccExit = $LASTEXITCODE
    "--- ISCC $v (exit $isccExit) ---"; $out | ForEach-Object { "$_" }
    if ($isccExit -ne 0) { throw "ISCC failed for $v with exit code $isccExit" }
    $found = @(Get-ChildItem "$work\out$v" -Filter '*-setup.exe')
    if ($found.Count -ne 1) { throw "expected exactly one setup exe for $v, found $($found.Count)" }
    $setup[$v] = $found[0].FullName
  }

  # --- per-user data at the real default path; the installer must never touch it ---
  New-Item -ItemType Directory -Force (Join-Path $data 'server') | Out-Null
  $createdData = $true
  'sessions' | Set-Content (Join-Path $data 'sessions.json')
  'memory' | Set-Content (Join-Path $data 'memory.db')
  'port' | Set-Content (Join-Path $data 'server\server.port')
  $dataSnapshot = TreeHash $data
  Check ($dataSnapshot -match 'sessions\.json' -and $dataSnapshot -match 'server\.port') 'data sentinel seeded at the default app data path'

  # ===== Scenario A: {app}\bin is already on PATH before installing =====
  $preset = if ($origPath -ceq '') { $bin.ToUpper() } else { "$origPath;" + $bin.ToUpper() }
  SetRawPath $preset
  $presetState = [pscustomobject]@{ Exists = $true; Kind = 'ExpandString'; Value = $preset }
  Check ((Install $setup.v1 "$work\a-install.log") -eq 0) 'A: v1 installs silently (exit 0)'
  Check (Test-PathStateEqual (CurPath) $presetState) 'A: install left the preexisting PATH value byte-identical'
  Check (-not (Marker)) 'A: no marker recorded for a preexisting entry'
  Check ((Test-Path $appExe) -and (Test-Path $srvExe) -and (Test-Path (Join-Path $bin 'gsd.cmd'))) 'A: v1 files present'
  Check (DataIntact) 'A: data folder identical after install'
  $v1 = @{ app = Hash $appExe; srv = Hash $srvExe }

  $p = Hold $srvExe
  Check ((-not $p.HasExited) -and (Locked $srvExe)) 'A: precondition, the server exe really is locked'
  $code = Install $setup.v2 "$work\a-upgrade-locked.log"
  Check ($code -eq 7) "A: upgrade with the server running exits exactly 7 (got $code)"
  Preflight-Refusal $p $v1 'A upgrade'
  Release $p
  $p = Hold $appExe
  Check ((-not $p.HasExited) -and (Locked $appExe)) 'A: precondition, the app exe really is locked'
  $code = Install $setup.v2 "$work\a-upgrade-locked-app.log"
  Check ($code -eq 7) "A: upgrade with the app running exits exactly 7 (got $code)"
  Preflight-Refusal $p $v1 'A upgrade (app)'
  Release $p

  # An open session (the stand-in server reports one while standin-sessions.txt sits next to it): Setup must refuse.
  # Exit 7 is Inno's code for a refused PrepareToInstall; the log tail is printed in full so the reason is visible.
  # The same upgrade succeeds below once the file is gone, so the only difference between the two runs is the session.
  $sessionsFile = Join-Path $app 'standin-sessions.txt'
  'one session' | Set-Content -LiteralPath $sessionsFile
  Check ((((& $srvExe status) -join ' ') -match '^running; endpoint ') -and ((& $srvExe list --json) -join '' -ceq '[{"id":"s1"}]')) 'A: precondition, the stand-in server reports an open session'
  $code = Install $setup.v2 "$work\a-upgrade-sessions.log" -ShowLog
  Check ($code -eq 7) "A: upgrade with an open session exits exactly 7 (got $code)"
  Check (((Hash $appExe) -eq $v1.app) -and ((Hash $srvExe) -eq $v1.srv)) 'A: the session refusal replaced neither exe'
  Check (DataIntact) 'A: data folder identical after the session refusal'
  Remove-Item -LiteralPath $sessionsFile -Force

  Check ((Install $setup.v2 "$work\a-upgrade.log") -eq 0) 'A: upgrade succeeds once nothing runs'
  Check (((Hash $appExe) -ne $v1.app) -and ((Hash $srvExe) -ne $v1.srv)) 'A: both exes were replaced'
  Check (DataIntact) 'A: data folder identical after upgrade'
  $v2 = @{ app = Hash $appExe; srv = Hash $srvExe }

  # The documented recovery: {app}\previous holds the v1 pair; copying it back (nothing running) restores v1.
  $prevApp = Join-Path $app 'previous\0xenz0-dev-shell.exe'
  $prevSrv = Join-Path $app 'previous\gentle-shell-server.exe'
  Check ((Test-Path $prevApp) -and (Test-Path $prevSrv) -and ((Hash $prevApp) -eq $v1.app) -and ((Hash $prevSrv) -eq $v1.srv)) 'A: {app}\previous holds the v1 pair, byte for byte'
  Copy-Item -LiteralPath $prevApp -Destination $appExe -Force
  Copy-Item -LiteralPath $prevSrv -Destination $srvExe -Force
  Check (((Hash $appExe) -eq $v1.app) -and ((Hash $srvExe) -eq $v1.srv)) 'A: manual recovery from {app}\previous put the v1 pair back'
  Check (DataIntact) 'A: data folder identical after the manual recovery'
  Check ((Install $setup.v2 "$work\a-upgrade-again.log") -eq 0) 'A: upgrade to v2 again after the recovery succeeds'
  Check (((Hash $appExe) -eq $v2.app) -and ((Hash $srvExe) -eq $v2.srv)) 'A: the installed pair is v2 again'

  $p = Hold $appExe
  Check ((-not $p.HasExited) -and (Locked $appExe)) 'A: precondition, the app exe is locked before uninstalling'
  $code = Unins "$work\a-uninstall-locked.log"
  Check ($code -ne 0) "A: uninstall with the app running exits non-zero (got $code)"
  Check ((Test-Path $appExe) -and (Test-Path $srvExe) -and (Test-Path (Join-Path $bin 'gsd.cmd'))) 'A: refused uninstall left every file'
  Check (((Hash $appExe) -eq $v2.app) -and ((Hash $srvExe) -eq $v2.srv)) 'A: refused uninstall changed no exe'
  Check (Test-PathStateEqual (CurPath) $presetState) 'A: refused uninstall left PATH untouched'
  Check (-not $p.HasExited) 'A: refused uninstall did not terminate the process'
  Check (DataIntact) 'A: data folder identical after refused uninstall'
  Release $p
  Check ((Unins "$work\a-uninstall.log") -eq 0) 'A: uninstall succeeds once nothing runs'
  Check (-not (Test-Path $appExe) -and -not (Test-Path $srvExe)) 'A: uninstall removed the program exes'
  Check (Test-PathStateEqual (CurPath) $presetState) 'A: uninstall left the preexisting PATH entry and the whole value byte-identical'
  Check (DataIntact) 'A: data folder identical after uninstall'

  # ===== Scenario B: the installer adds {app}\bin; uninstall must restore the original PATH exactly =====
  Restore-PathState $pathBackend $origState
  Check ((Install $setup.v1 "$work\b-install.log") -eq 0) 'B: v1 installs silently (exit 0)'
  $expectedB = Get-ExpectedInstalledState $origState $bin
  $installedB = CurPath
  Check (Test-PathStateEqual $installedB $expectedB) "B: install left exactly the expected PATH (existence, type, value): expected $(Format-PathState $expectedB), now $(Format-PathState $installedB)"
  Check (Marker) 'B: marker recorded for the entry the installer added'
  Check ((Unins "$work\b-uninstall.log") -eq 0) 'B: uninstall succeeds'
  $now = CurPath
  Check (Test-PathStateEqual $now $origState) "B: uninstall restored the original PATH exactly (existence, type, value): original $(Format-PathState $origState), now $(Format-PathState $now)"
  Check (-not (Marker)) 'B: marker removed with the uninstall'
  Check (DataIntact) 'B: data folder identical after uninstall'

  # ===== Scenario C: a later duplicate the user added stays; only the installer's (first) entry goes =====
  Restore-PathState $pathBackend $origState
  Check ((Install $setup.v1 "$work\c-install.log") -eq 0) 'C: v1 installs silently (exit 0)'
  $installedC = CurPath
  Check (Test-PathStateEqual $installedC $expectedB) "C: install left exactly the expected PATH (existence, type, value): expected $(Format-PathState $expectedB), now $(Format-PathState $installedC)"
  $dup = Add-UserEntry $installedC $bin
  & $pathBackend.Write $dup.Value $dup.Kind
  Check ((Unins "$work\c-uninstall.log") -eq 0) 'C: uninstall succeeds'
  $now = CurPath
  Check (Test-PathStateEqual $now $expectedB) "C: uninstall removed only the installer's entry; the user's later duplicate stayed and the type was kept: expected $(Format-PathState $expectedB), now $(Format-PathState $now)"
  Check (-not (Test-Path $appExe)) 'C: program removed'
  Check (DataIntact) 'C: data folder identical after uninstall'

  # ===== Scenarios D-I: synthesized original PATH states (see the helpers) =====
  $none = [pscustomobject]@{ Exists = $false; Kind = $null; Value = $null }
  $one = "$work\qa-one"; $two = "$work\qa-two"
  Original-PathScenario 'D: original PATH is REG_SZ' (St 'String' "$one;$two") (St 'String' "$one;$two;$bin")
  Original-PathScenario 'E: original PATH is absent' $none (St 'ExpandString' $bin)
  Original-PathScenario 'F: original PATH is REG_EXPAND_SZ with an unexpanded variable' (St 'ExpandString' "%SystemRoot%\qa-one;$two") (St 'ExpandString' "%SystemRoot%\qa-one;$two;$bin")
  Original-PathScenario 'G: original PATH is an existing empty REG_SZ' (St 'String' '') (St 'String' $bin)
  Original-PathScenario 'H: original PATH is REG_SZ with a trailing semicolon' (St 'String' "$one;") (St 'String' "$one;;$bin")
  Edited-PathScenario 'I: the user edits PATH after an install that created it' $none (St 'ExpandString' $bin) "$two" (St 'ExpandString' "$two")
}
catch {
  $crashed = $true
  [void]$failures.Add("script error: $($_.Exception.Message)")
  "FAIL: script error: $($_.Exception.Message)"
}
finally {
  # Best-effort, bounded cleanup on every path. Only processes started above are touched.
  foreach ($p in $started) { Release $p }
  Start-Sleep -Seconds 2
  try {
    $leftover = @(Get-ChildItem -LiteralPath $app -Filter 'unins*.exe' -ErrorAction SilentlyContinue)
    if ($leftover.Count -eq 1) { Run $leftover[0].FullName ((Silent)) | Out-Null }
  } catch { "cleanup: uninstall failed: $($_.Exception.Message)" }
  try { Restore-PathState $pathBackend $origState } catch { "cleanup: could not restore PATH: $($_.Exception.Message)" }
  try { if (Test-Path $MarkerKey) { Remove-Item $MarkerKey -Recurse -Force } } catch {}
  try { if (Test-Path $UninstallKey) { Remove-Item $UninstallKey -Recurse -Force } } catch {}
  # Retried: a just-released process or a self-deleting uninstaller can hold a file for a moment.
  if ($createdData) {
    for ($i = 0; $i -lt 5 -and (Test-Path -LiteralPath $data); $i++) { try { Remove-Item -LiteralPath $data -Recurse -Force } catch { Start-Sleep -Seconds 3 } }
    if (Test-Path -LiteralPath $data) { "cleanup: could not remove $data" }
  }
  for ($i = 0; $i -lt 5 -and (Test-Path -LiteralPath $work); $i++) { try { Remove-Item -LiteralPath $work -Recurse -Force } catch { Start-Sleep -Seconds 3 } }
  if (Test-Path -LiteralPath $work) { "cleanup: could not remove $work" }
}
if (-not (Test-PathStateEqual (CurPath) $origState)) { [void]$failures.Add("PATH was not restored exactly: original $(Format-PathState $origState), now $(Format-PathState (CurPath))") }
if (-not $crashed -and $script:checks -ne $ExpectedChecks) {
  [void]$failures.Add("ran $($script:checks) checks, expected ${ExpectedChecks}: the run is incomplete and proves nothing")
}
if ($failures.Count) { "FAILED ($($failures.Count)):"; $failures | ForEach-Object { " - $_" }; exit 1 }
"installer QA passed: $($script:checks) checks, on this runner only"
