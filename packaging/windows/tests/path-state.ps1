# Exact snapshot/restore of the user PATH registry value: existence, type (REG_SZ vs REG_EXPAND_SZ) and raw,
# unexpanded value. Pure logic over a "backend" so it is tested with an in-memory fake (path-state.test.mjs);
# only New-RegistryPathBackend touches the registry, and only the runner QA script calls it.
# A backend is a hashtable of scriptblocks: Read -> $null (absent) or @{Kind; Value}; Write(value, kind); Delete.

function Get-PathState($backend) {
  $r = & $backend.Read
  if ($null -eq $r) { [pscustomobject]@{ Exists = $false; Kind = $null; Value = $null } }
  else { [pscustomobject]@{ Exists = $true; Kind = [string]$r.Kind; Value = [string]$r.Value } }
}

function Restore-PathState($backend, $state) {
  if ($state.Exists) { & $backend.Write $state.Value $state.Kind } else { & $backend.Delete }
}

# Strict: same existence, same type, same raw value, case-sensitive. Absent is not an empty value.
function Test-PathStateEqual($a, $b) {
  if ([bool]$a.Exists -ne [bool]$b.Exists) { return $false }
  if (-not $a.Exists) { return $true }
  ($a.Kind -ceq $b.Kind) -and ($a.Value -ceq $b.Value)
}

# For steps where the installer itself rewrites the value (it always writes REG_EXPAND_SZ): absent reads as ''.
function Get-PathValue($state) { if ($state.Exists) { [string]$state.Value } else { '' } }

# What the installer must leave after adding $entry to an original PATH: an absent value is created as
# REG_EXPAND_SZ holding just the entry; an existing value keeps its type and gets "<old>;<entry>", or just the entry
# when it is empty (no leading ';'). Used by the runner QA for the expected state; see installer-path-model.cases.ps1.
function Get-ExpectedInstalledState($orig, $entry) {
  if (-not $orig.Exists) { return [pscustomobject]@{ Exists = $true; Kind = 'ExpandString'; Value = [string]$entry } }
  $value = if ($orig.Value -ceq '') { [string]$entry } else { "$($orig.Value);$entry" }
  [pscustomobject]@{ Exists = $true; Kind = [string]$orig.Kind; Value = $value }
}

# A user edit: one more entry appended to the PATH as it is now, with the type it has now (never forced).
function Add-UserEntry($state, $entry) {
  [pscustomobject]@{ Exists = $true; Kind = [string]$state.Kind; Value = "$($state.Value);$entry" }
}

function Format-PathState($state) {
  if (-not $state.Exists) { return '<absent>' }
  "$($state.Kind): $($state.Value)"
}

# The real thing: HKCU\Environment\Path, read without expanding variables.
function New-RegistryPathBackend {
  @{
    Read = {
      $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $false)
      try {
        if ($key.GetValueNames() -notcontains 'Path') { $null }
        else { @{ Kind = [string]$key.GetValueKind('Path'); Value = [string]$key.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames) } }
      } finally { $key.Close() }
    }
    Write = {
      param($value, $kind)
      $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
      try { $key.SetValue('Path', $value, [Microsoft.Win32.RegistryValueKind]$kind) } finally { $key.Close() }
    }
    Delete = {
      $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
      try { $key.DeleteValue('Path', $false) } finally { $key.Close() }
    }
  }
}
