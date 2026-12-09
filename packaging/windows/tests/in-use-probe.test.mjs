// Isolated check of the Win32 semantics AppFileInUse relies on (see installer.iss): a copy of an exe in a
// temp folder is FREE while idle and INUSE while that copy runs. It does NOT run the Inno script, and
// touches nothing outside the temp folder. Windows only. Run: node --test packaging/windows/tests/in-use-probe.test.mjs
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const PROBE = join(dirname(fileURLToPath(import.meta.url)), "in-use-probe.ps1");
const probe = (path) =>
  spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", PROBE, path], { encoding: "utf8" });

test("an idle exe is FREE, a running copy is INUSE, and probing never changes the file", { skip: process.platform !== "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "in-use-probe-"));
  let child;
  try {
    const exe = join(dir, "probe-target.exe");
    copyFileSync(process.execPath, exe);
    const before = readFileSync(exe).length;
    assert.equal(probe(exe).stdout.trim(), "FREE");
    child = spawn(exe, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(probe(exe).stdout.trim(), "INUSE");
    assert.equal(probe(join(dir, "missing.exe")).stdout.trim(), "INUSE", "a missing file is not opened-created: the probe reports it cannot open it");
    assert.equal(readFileSync(exe).length, before);
  } finally {
    child?.kill();
    await new Promise((r) => setTimeout(r, 500));
    rmSync(dir, { recursive: true, force: true });
  }
});
