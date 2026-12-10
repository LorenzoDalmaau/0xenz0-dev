# Cases for installer-path-model.ps1. Usage: -File installer-path-model.cases.ps1 [-Legacy]. Prints PASS/FAIL lines.
param([switch]$Legacy)
. (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) 'installer-path-model.ps1')
. (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) 'path-state.ps1')
$entry = 'APP\bin'
function S($kind, $value) { @{ Kind = $kind; Value = $value } }
function Snap($reg) { [pscustomobject]@{ Exists = $reg.Path.Exists; Kind = $reg.Path.Kind; Value = $reg.Path.Value } }
function Round-Trip($name, $original, [scriptblock]$between = $null) {
  $reg = New-ModelRegistry $original
  $before = Snap $reg
  Model-Install $reg $entry -Legacy:$Legacy
  if ($between) { & $between $reg }
  Model-Uninstall $reg $entry -Legacy:$Legacy
  $ok = Test-PathStateEqual $before (Snap $reg)
  if ($ok) { "PASS $name" } else { "FAIL $name (original $(Format-PathState $before), after $(Format-PathState (Snap $reg)))" }
}
function Expect($name, $reg, $expected) {
  if (Test-PathStateEqual ([pscustomobject]$expected) (Snap $reg)) { "PASS $name" } else { "FAIL $name (expected $(Format-PathState ([pscustomobject]$expected)), got $(Format-PathState (Snap $reg)))" }
}

Round-Trip 'REG_EXPAND_SZ with an unexpanded variable round-trips' (S 'ExpandString' '%SystemRoot%\a;C:\b')
Round-Trip 'REG_SZ round-trips (type kept)' (S 'String' 'C:\a;C:\b')
Round-Trip 'existing empty REG_SZ stays empty, not absent' (S 'String' '')
Round-Trip 'existing empty REG_EXPAND_SZ stays empty' (S 'ExpandString' '')
Round-Trip 'absent stays absent (not an empty value)' $null
Round-Trip 'a trailing semicolon survives' (S 'String' 'C:\a;')
Round-Trip 'a leading semicolon survives' (S 'ExpandString' ';C:\a')

# Preexisting entry (any case): the installer neither adds nor removes anything.
$reg = New-ModelRegistry (S 'String' 'C:\a;app\BIN;C:\b'); Model-Install $reg $entry -Legacy:$Legacy; Model-Uninstall $reg $entry -Legacy:$Legacy
Expect 'a preexisting entry is left exactly as it was (type kept)' $reg @{ Exists = $true; Kind = 'String'; Value = 'C:\a;app\BIN;C:\b' }

# Unsupported/malformed type: fail closed, nothing written or removed.
$reg = New-ModelRegistry (S 'DWord' '5'); Model-Install $reg $entry -Legacy:$Legacy; Model-Uninstall $reg $entry -Legacy:$Legacy
Expect 'a non-string PATH value is never touched' $reg @{ Exists = $true; Kind = 'DWord'; Value = '5' }

# Later edits by the user are kept.
$reg = New-ModelRegistry (S 'String' 'C:\a'); Model-Install $reg $entry -Legacy:$Legacy; $reg.Path.Value += ';C:\user'; Model-Uninstall $reg $entry -Legacy:$Legacy
Expect 'an entry the user appended after install stays (type kept)' $reg @{ Exists = $true; Kind = 'String'; Value = 'C:\a;C:\user' }
$reg = New-ModelRegistry $null; Model-Install $reg $entry -Legacy:$Legacy; $reg.Path.Value += ';C:\user'; Model-Uninstall $reg $entry -Legacy:$Legacy
Expect 'user edits after an install that created PATH are kept (value not deleted)' $reg @{ Exists = $true; Kind = 'ExpandString'; Value = 'C:\user' }
$reg = New-ModelRegistry (S 'String' 'C:\a'); Model-Install $reg $entry -Legacy:$Legacy; $reg.Path.Value += ";$entry"; Model-Uninstall $reg $entry -Legacy:$Legacy
Expect 'a later duplicate the user added stays; only the first entry goes' $reg @{ Exists = $true; Kind = 'String'; Value = "C:\a;$entry" }
$reg = New-ModelRegistry (S 'String' 'C:\a'); Model-Install $reg $entry -Legacy:$Legacy; $reg.Path.Value = 'C:\a'; Model-Uninstall $reg $entry -Legacy:$Legacy
Expect 'the entry is already gone: nothing is written' $reg @{ Exists = $true; Kind = 'String'; Value = 'C:\a' }

# No marker (an install from before the marker, or a hand-made entry): never removed.
$reg = New-ModelRegistry (S 'String' "C:\a;$entry"); Model-Uninstall $reg $entry -Legacy:$Legacy
Expect 'no marker, no removal' $reg @{ Exists = $true; Kind = 'String'; Value = "C:\a;$entry" }

# The QA's expected-state helpers must agree with the intended algorithm for every kind of original PATH,
# including absent and empty (no leading ';') and REG_SZ (type kept), and a user edit must keep the type.
foreach ($o in @(
  @{ Name = 'absent'; State = $null },
  @{ Name = 'empty REG_SZ'; State = (S 'String' '') },
  @{ Name = 'empty REG_EXPAND_SZ'; State = (S 'ExpandString' '') },
  @{ Name = 'REG_SZ'; State = (S 'String' 'C:\a;C:\b') },
  @{ Name = 'REG_EXPAND_SZ with %SystemRoot%'; State = (S 'ExpandString' '%SystemRoot%\a;C:\b') })) {
  $orig = $o
  $reg = New-ModelRegistry $orig.State
  $origSnap = Snap $reg
  Model-Install $reg $entry -Legacy:$Legacy
  $installed = Snap $reg
  $expectedInstalled = Get-ExpectedInstalledState $origSnap $entry
  if (Test-PathStateEqual $expectedInstalled $installed) { "PASS expected installed state matches the algorithm: $($orig.Name)" } else { "FAIL expected installed state matches the algorithm: $($orig.Name) (expected $(Format-PathState $expectedInstalled), model $(Format-PathState $installed))" }
  # later duplicate added by the user, with the type PATH has at that moment (never forced)
  $dup = Add-UserEntry $installed $entry
  $reg.Path.Value = $dup.Value; $reg.Path.Kind = $dup.Kind
  Model-Uninstall $reg $entry -Legacy:$Legacy
  if (Test-PathStateEqual $expectedInstalled (Snap $reg)) { "PASS a later duplicate leaves the installed state, type kept: $($orig.Name)" } else { "FAIL a later duplicate leaves the installed state, type kept: $($orig.Name) (expected $(Format-PathState $expectedInstalled), got $(Format-PathState (Snap $reg)))" }
}
$s1 = Add-UserEntry ([pscustomobject]@{ Exists = $true; Kind = 'String'; Value = 'x' }) 'y'
if ($s1.Kind -ceq 'String' -and $s1.Value -ceq 'x;y') { 'PASS Add-UserEntry keeps REG_SZ' } else { 'FAIL Add-UserEntry keeps REG_SZ' }
$s2 = Add-UserEntry ([pscustomobject]@{ Exists = $true; Kind = 'ExpandString'; Value = 'x' }) 'y'
if ($s2.Kind -ceq 'ExpandString' -and $s2.Value -ceq 'x;y') { 'PASS Add-UserEntry keeps REG_EXPAND_SZ' } else { 'FAIL Add-UserEntry keeps REG_EXPAND_SZ' }
