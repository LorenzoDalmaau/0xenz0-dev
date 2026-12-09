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
const SCRIPT = readFileSync(join(HERE, "ensure-inno-setup.ps1"), "utf8");
const FUNCTION = SCRIPT.slice(SCRIPT.indexOf("function Get-IsccVersion"), SCRIPT.indexOf("\n}\n", SCRIPT.indexOf("function Get-IsccVersion")) + 3);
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
