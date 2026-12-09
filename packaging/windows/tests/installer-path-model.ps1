# A MODEL of the installer's user-PATH handling (installer.iss: [Registry] Path entry, NeedsAddPath, AppendedPath,
# RemovePathEntry, CurUninstallStepChanged) over an in-memory registry that follows the documented Inno semantics.
# It is NOT the installer and proves nothing about Inno itself: it pins the intended algorithm, and
# installer-path-model.test.mjs checks the .iss text still has each piece the model relies on. -Legacy models the
# previous installer (always REG_EXPAND_SZ, {olddata}, RegWriteExpandStringValue) and is kept so the tests can show
# the reported defect.
#
# Documented behaviour the model encodes (jrsoftware.org/ishelp):
#   [Registry] flag preservestringtype: an existing REG_SZ/REG_EXPAND_SZ value keeps its type; otherwise it is
#     created with ValueType. {olddata} is silently removed when the value is absent or not a string type.
#   RegWriteStringValue: an existing REG_EXPAND_SZ stays REG_EXPAND_SZ, otherwise REG_SZ.
#   RegQueryStringValue reads only REG_SZ/REG_EXPAND_SZ (False otherwise); RegValueExists; RegDeleteValue.
# A registry here: @{ Path = @{Exists;Kind;Value}; Marker = @{ Added = $null|string; Created = $null|string } }

function New-ModelRegistry($path) {
  @{ Path = $(if ($path) { @{ Exists = $true; Kind = $path.Kind; Value = $path.Value } } else { @{ Exists = $false; Kind = $null; Value = $null } })
     Marker = @{ Added = $null; Created = $null } }
}
function IsString($kind) { $kind -eq 'String' -or $kind -eq 'ExpandString' }
function Model-PathHasEntry($path, $entry) { ";$path;".ToUpperInvariant().Contains(";$entry;".ToUpperInvariant()) }
function Model-AppendedPath($old, $entry) { if ($old -ceq '') { $entry } else { "$old;$entry" } }
function Model-RemovePathEntry($path, $entry) {
  $r = ";$path;"; $key = ";$entry;"
  $p = $r.ToUpperInvariant().IndexOf($key.ToUpperInvariant())
  if ($p -ge 0) { $r = $r.Remove($p, $entry.Length + 1) }   # first whole entry only
  if ($r.Length -le 2) { '' } else { $r.Substring(1, $r.Length - 2) }   # Pascal Copy with a count < 1 is ''
}

function Model-Install($reg, $entry, [switch]$Legacy) {
  $p = $reg.Path
  if ($Legacy) {
    $old = if ($p.Exists -and (IsString $p.Kind)) { $p.Value } else { '' }
    if (-not (Model-PathHasEntry $old $entry)) {
      $reg.Marker.Added = $entry
      $p.Exists = $true; $p.Kind = 'ExpandString'; $p.Value = "$old;$entry"   # {olddata};{app}\bin, ValueType expandsz
    }
    return
  }
  # NeedsAddPath: absent -> add; exists but not REG_SZ/REG_EXPAND_SZ (or unreadable) -> leave PATH alone (fail closed)
  if ($p.Exists) {
    if (-not (IsString $p.Kind)) { return }
    if (Model-PathHasEntry $p.Value $entry) { return }
  }
  $reg.Marker.Added = $entry                                  # proves this installation adds the entry
  if (-not $p.Exists) { $reg.Marker.Created = '1' }           # proves it also created the value
  $old = if ($p.Exists) { $p.Value } else { '' }
  $kind = if ($p.Exists) { $p.Kind } else { 'ExpandString' }  # preservestringtype
  $p.Exists = $true; $p.Kind = $kind; $p.Value = Model-AppendedPath $old $entry
}

function Model-Uninstall($reg, $entry, [switch]$Legacy) {
  $p = $reg.Path
  try {
    if (-not $p.Exists -or -not (IsString $p.Kind)) { return }                 # unreadable/unsupported: do nothing
    if ($null -eq $reg.Marker.Added -or $reg.Marker.Added -ine $entry) { return }  # not demonstrably ours
    $new = Model-RemovePathEntry $p.Value $entry
    if ($new -ceq $p.Value) { return }
    if ($Legacy) { $p.Kind = 'ExpandString'; $p.Value = $new; return }
    if ($new -ceq '' -and $reg.Marker.Created -ceq '1') { $p.Exists = $false; $p.Kind = $null; $p.Value = $null; return }
    $p.Value = $new                                                            # RegWriteStringValue keeps the type
  } finally { $reg.Marker.Added = $null; $reg.Marker.Created = $null }          # uninsdeletevalue
}
