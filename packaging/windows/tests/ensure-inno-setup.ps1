# Makes sure Inno Setup >= MinVersion is available on a GitHub-hosted runner and writes the ISCC.exe path to
# $GITHUB_OUTPUT (iscc=...). It installs software, so it refuses to do anything unless GITHUB_ACTIONS=true,
# RUNNER_ENVIRONMENT=github-hosted and RUNNER_TEMP is set. Never run it on a person's computer.
#
# 1. An ISCC already on the image is used when its version is >= MinVersion.
# 2. Otherwise the pinned official installer (github.com/jrsoftware/issrc release asset, published by the Inno Setup
#    author) is downloaded, its SHA-256 compared with the pinned value (a mismatch stops here, nothing is run) and
#    only then installed silently, per user, into a folder under RUNNER_TEMP.
# 3. The ISCC that will be used must report a version >= MinVersion, else this fails.
param(
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][string]$Sha256,
  [string]$MinVersion = '6.4.0'
)
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or -not $env:RUNNER_TEMP) {
  [Console]::Error.WriteLine('refused: this script installs software and only runs on a GitHub-hosted runner')
  exit 2
}
$ErrorActionPreference = 'Stop'

# ISCC.exe carries no usable file version (a hosted image reports 0.0.0.0), so the version comes from three sources and
# the LOWEST readable one is used, so a stale value can only make this stricter: the compiler's own banner (run with no
# arguments it prints "Compiler engine version: Inno Setup X.Y.Z"), the file version of the engine DLL next to it, and
# the Inno Setup uninstall entry. 0.0.0.0 counts as unreadable. When none is readable this throws and prints what it saw.
function Get-IsccVersion([string]$path, [string[]]$registryKeys = @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Inno Setup 6_is1', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Inno Setup 6_is1')) {
  $versions = [System.Collections.Generic.List[version]]::new()
  $seen = [System.Collections.Generic.List[string]]::new()
  $add = {
    param($source, $text)
    $seen.Add("${source}: '$text'")
    if ("$text" -match '^\d+\.\d+(\.\d+){0,2}') {
      $v = [version]$Matches[0]
      if ($v -gt [version]'0.0.0.0') { $versions.Add($v) }
    }
  }
  try {
    $banner = (& $path 2>&1 | Out-String)
    # ISCC with no arguments prints its usage and exits 1. GitHub ends a step with the last native exit code, so forget it.
    $global:LASTEXITCODE = 0
    $m = [regex]::Match($banner, 'Compiler engine version:\s*Inno Setup\s+(\d+\.\d+(\.\d+)*)')
    $head = (($banner -split "`r?`n" | Where-Object { $_.Trim() } | Select-Object -First 4) -join ' | ')
    & $add 'banner' $(if ($m.Success) { $m.Groups[1].Value } else { $head })
  } catch { $seen.Add("banner failed: $($_.Exception.Message)") }
  $dll = Join-Path (Split-Path -Parent $path) 'ISCmplr.dll'
  if (Test-Path -LiteralPath $dll) { & $add 'ISCmplr.dll' (Get-Item -LiteralPath $dll).VersionInfo.FileVersion }
  foreach ($key in $registryKeys) {
    if (Test-Path -LiteralPath $key) { & $add "registry $($key.Substring(0, 4))" (Get-ItemProperty -LiteralPath $key).DisplayVersion }
  }
  if ($versions.Count -eq 0) { throw "cannot read the version of $path; saw: $($seen -join '; ')" }
  Write-Host "ISCC version sources: $($seen -join '; ')"
  ($versions | Sort-Object | Select-Object -First 1)
}

$min = [version]$MinVersion
$iscc = $null
foreach ($root in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
  if (-not $root) { continue }
  $candidate = Join-Path $root 'Inno Setup 6\ISCC.exe'
  if (Test-Path -LiteralPath $candidate) {
    $found = Get-IsccVersion $candidate
    Write-Output "image ISCC: $candidate version $found"
    if ($found -ge $min) { $iscc = $candidate; break }
    Write-Output "image ISCC is older than $min; installing the pinned $Version"
  }
}

if (-not $iscc) {
  if ($Sha256 -notmatch '^[0-9a-f]{64}$') { throw 'the pinned SHA-256 must be 64 lowercase hex digits' }
  $url = "https://github.com/jrsoftware/issrc/releases/download/is-$($Version -replace '\.', '_')/innosetup-$Version.exe"
  $setup = Join-Path $env:RUNNER_TEMP "innosetup-$Version.exe"
  Invoke-WebRequest -Uri $url -OutFile $setup -MaximumRedirection 5
  $actual = (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actual -ne $Sha256) {
    Remove-Item -LiteralPath $setup -Force
    throw "SHA-256 mismatch for $url`: expected $Sha256, got $actual"
  }
  Write-Output "SHA-256 verified: $actual"
  $dir = Join-Path $env:RUNNER_TEMP 'inno-setup'
  $p = Start-Process -FilePath $setup -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER', "/DIR=`"$dir`"" -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "Inno Setup installer exited with $($p.ExitCode)" }
  $iscc = Join-Path $dir 'ISCC.exe'
  if (-not (Test-Path -LiteralPath $iscc)) { throw "ISCC.exe not found at $iscc after installing" }
}

$version = Get-IsccVersion $iscc
if ($version -lt $min) { throw "ISCC $version is older than the required $min" }
Write-Output "using ISCC $version at $iscc"
if ($env:GITHUB_OUTPUT) {
  "iscc=$iscc" | Out-File -FilePath $env:GITHUB_OUTPUT -Encoding utf8 -Append
  "version=$version" | Out-File -FilePath $env:GITHUB_OUTPUT -Encoding utf8 -Append
}
exit 0
