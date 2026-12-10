// Get-IsccVersion is the one part of ensure-inno-setup.ps1 that can run anywhere: it only runs the program it is
// pointed at with no arguments and reads files next to it. These tests extract the function from the script and run it
// in Windows PowerShell against a stand-in "compiler" (a .cmd file that prints a banner) in a temporary folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// A checkout on Windows may turn the script's line endings into CRLF, so the function is cut out of LF-normalised text.
export function extractFunction(text) {
  const lf = text.replace(/\r\n/g, "\n");
  const start = lf.indexOf("function Get-IsccVersion");
  const end = lf.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start, "Get-IsccVersion was not found in ensure-inno-setup.ps1");
  return lf.slice(start, end + 3);
}
const SCRIPT = readFileSync(join(HERE, "ensure-inno-setup.ps1"), "utf8");
const FUNCTION = extractFunction(SCRIPT);
const powershell = spawnSync("powershell.exe", ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.Major"], { encoding: "utf8" });
const skip = powershell.status !== 0 && "Windows PowerShell is not available";

function run(banner) {
  const dir = mkdtempSync(join(tmpdir(), "iscc-version-"));
  try {
    const fake = join(dir, "ISCC.cmd");
    writeFileSync(fake, `@echo off\r\n${banner.map((line) => `echo ${line}`).join("\r\n")}\r\n`);
    const code = `${FUNCTION}\n$v = Get-IsccVersion '${fake.replaceAll("'", "''")}' @()\nWrite-Output "RESULT=$v"`;
    const out = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", code], { encoding: "utf8" });
    return { status: out.status, text: `${out.stdout}${out.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the version comes from the compiler's own banner", { skip }, () => {
  const out = run(["Inno Setup 6 Command-Line Compiler", "Copyright (C) 1997-2026 Jordan Russell", "", "Compiler engine version: Inno Setup 6.7.4"]);
  assert.equal(out.status, 0, out.text);
  assert.match(out.text, /RESULT=6\.7\.4/);
});

test("an older banner is reported as older, never rounded up", { skip }, () => {
  const out = run(["Compiler engine version: Inno Setup 6.2.2"]);
  assert.equal(out.status, 0, out.text);
  assert.match(out.text, /RESULT=6\.2\.2/);
});

test("an unreadable or all-zero version fails closed and says what it saw", { skip }, () => {
  const out = run(["Compiler engine version: Inno Setup 0.0.0.0"]);
  assert.notEqual(out.status, 0);
  assert.match(out.text, /cannot read the version/);
  assert.match(out.text, /banner: '0\.0\.0\.0'/);
  const none = run(["no version here"]);
  assert.notEqual(none.status, 0);
  assert.match(none.text, /banner: 'no version here'/);
});

test("the function is found whether the script has LF or CRLF line endings", () => {
  const lf = SCRIPT.replace(/\r\n/g, "\n");
  const crlf = lf.replace(/\n/g, "\r\n");
  assert.equal(extractFunction(crlf), extractFunction(lf));
  assert.match(extractFunction(crlf), /^function Get-IsccVersion[\s\S]*\n}\n$/);
});

test("a missing function can never look like a failed-closed result", { skip }, () => {
  // Without the function PowerShell reports 'not recognized' and still exits 0: the tests above must see RESULT=.
  const out = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `${FUNCTION}\n(Get-Command Get-IsccVersion).CommandType`], { encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /Function/);
});

test("running the compiler for its banner leaves no failing exit code behind", { skip }, () => {
  // The real ISCC exits 1 when started without arguments, and a GitHub step ends with the last native exit code.
  const dir = mkdtempSync(join(tmpdir(), "iscc-exit-"));
  try {
    const fake = join(dir, "ISCC.cmd");
    writeFileSync(fake, "@echo off\r\necho Compiler engine version: Inno Setup 6.7.1\r\nexit /b 1\r\n");
    const code = `${FUNCTION}\n$null = Get-IsccVersion '${fake.replaceAll("'", "''")}' @()\nWrite-Output "LAST=$LASTEXITCODE"`;
    const out = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", code], { encoding: "utf8" });
    assert.equal(out.status, 0, `${out.stdout}${out.stderr}`);
    assert.match(out.stdout, /LAST=0/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the script ends with an explicit success exit code", () => {
  assert.match(SCRIPT.replace(/\r\n/g, "\n"), /\nexit 0\n$/);
});

test("BUILD-INFO takes the Inno Setup version from the ensure step, never from ISCC.exe's file version", () => {
  const workflow = readFileSync(join(HERE, "..", "..", "..", ".github", "workflows", "windows-installer.yml"), "utf8").replace(/\r\n/g, "\n");
  // ISCC.exe reports 0.0.0.0 on a hosted runner; a build record must not say so.
  assert.doesNotMatch(workflow, /\(Get-Item -LiteralPath \$env:ISCC\)\.VersionInfo/);
  assert.match(workflow, /ISCC_VERSION: \$\{\{ steps\.inno\.outputs\.version \}\}/);
  assert.match(workflow, /\$isccVersion = \$env:ISCC_VERSION/);
  assert.match(SCRIPT.replace(/\r\n/g, "\n"), /"version=\$version" \| Out-File -FilePath \$env:GITHUB_OUTPUT/);
});
