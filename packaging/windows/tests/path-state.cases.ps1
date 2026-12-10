# Deterministic cases for path-state.ps1 against an IN-MEMORY fake backend: no registry is read or written.
# Prints "PASS <name>" / "FAIL <name>"; run by path-state.test.mjs.
. (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) 'path-state.ps1')
function New-FakeBackend($initial) {
  $store = @{ Present = [bool]$initial; Kind = $null; Value = $null; Writes = 0; Deletes = 0 }
  if ($initial) { $store.Kind = $initial.Kind; $store.Value = $initial.Value }
  @{
    Store = $store
    Read = { if ($store.Present) { @{ Kind = $store.Kind; Value = $store.Value } } else { $null } }.GetNewClosure()
    Write = { param($value, $kind) $store.Present = $true; $store.Kind = $kind; $store.Value = $value; $store.Writes++ }.GetNewClosure()
    Delete = { $store.Present = $false; $store.Kind = $null; $store.Value = $null; $store.Deletes++ }.GetNewClosure()
  }
}
function Case($name, [scriptblock]$body) { if (& $body) { "PASS $name" } else { "FAIL $name" } }

foreach ($original in @(
  @{ Name = 'REG_EXPAND_SZ with an unexpanded variable'; State = @{ Kind = 'ExpandString'; Value = '%USERPROFILE%\bin;C:\tools' } },
  @{ Name = 'REG_SZ'; State = @{ Kind = 'String'; Value = 'C:\a;C:\b' } },
  @{ Name = 'existing but empty'; State = @{ Kind = 'String'; Value = '' } },
  @{ Name = 'absent'; State = $null })) {
  $o = $original
  Case "restore after the installer-style rewrite gives back exactly: $($o.Name)" {
    $b = New-FakeBackend $o.State
    $snapshot = Get-PathState $b
    $b.Write.Invoke(';C:\app\bin', 'ExpandString')          # what the installer does: always REG_EXPAND_SZ
    $b.Write.Invoke('totally;different', 'String')
    Restore-PathState $b $snapshot
    Test-PathStateEqual $snapshot (Get-PathState $b)
  }
}
Case 'restoring an absent value deletes it (does not leave an empty one)' {
  $b = New-FakeBackend $null; $s = Get-PathState $b
  $b.Write.Invoke('', 'ExpandString'); Restore-PathState $b $s
  (-not $b.Store.Present) -and $b.Store.Deletes -eq 1
}
Case 'restoring a present value never deletes' {
  $b = New-FakeBackend @{ Kind = 'String'; Value = 'x' }; $s = Get-PathState $b
  $b.Write.Invoke('y', 'ExpandString'); Restore-PathState $b $s
  $b.Store.Present -and $b.Store.Deletes -eq 0 -and $b.Store.Kind -eq 'String' -and $b.Store.Value -eq 'x'
}
Case 'the snapshot is a copy: later changes do not alter it' {
  $b = New-FakeBackend @{ Kind = 'String'; Value = 'x' }; $s = Get-PathState $b
  $b.Write.Invoke('y', 'ExpandString')
  $s.Exists -and $s.Kind -eq 'String' -and $s.Value -eq 'x'
}
$base = @{ Exists = $true; Kind = 'ExpandString'; Value = 'A;B' }
Case 'equality: identical states are equal' { Test-PathStateEqual $base ([pscustomobject]$base) }
Case 'equality: a different type is not equal' { -not (Test-PathStateEqual $base @{ Exists = $true; Kind = 'String'; Value = 'A;B' }) }
Case 'equality: a different case is not equal' { -not (Test-PathStateEqual $base @{ Exists = $true; Kind = 'ExpandString'; Value = 'a;b' }) }
Case 'equality: absent is not an empty value' { -not (Test-PathStateEqual @{ Exists = $false } @{ Exists = $true; Kind = 'String'; Value = '' }) }
Case 'equality: two absent states are equal' { Test-PathStateEqual @{ Exists = $false } @{ Exists = $false } }
Case 'value view treats absent as empty (for steps the installer rewrites)' { (Get-PathValue @{ Exists = $false }) -ceq '' -and (Get-PathValue $base) -ceq 'A;B' }
