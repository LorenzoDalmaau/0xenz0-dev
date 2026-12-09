// Isolated evidence for issue #31 (race between the in-use preflight and the file replace). Windows only, temp
// folder only; the only process started is a copy of node.exe from that folder, and it is killed at the end.
// It does NOT run Inno Setup. It documents, with real Win32 behaviour, that:
//   1. the preflight (AppFileInUse) is check-then-write: a process started after it makes the second replace
//      fail after the first succeeded, leaving a mixed pair (so the preflight alone is NOT atomic);
//   2. a running exe CAN be renamed, which is what a stage-then-swap-with-rollback or a versioned-directory
//      design relies on (see the plan in the issue report); it is not implemented in installer.iss.
// Run: node --test packaging/windows/tests/upgrade-race.test.mjs
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const PROBE = join(dirname(fileURLToPath(import.meta.url)), "in-use-probe.ps1");
const probe = (path) =>
  spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", PROBE, path], { encoding: "utf8" }).stdout.trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function scenario(body) {
  const dir = mkdtempSync(join(tmpdir(), "upgrade-race-"));
  let child;
  try {
    const app = join(dir, "0xenz0-dev-shell.exe");
    const server = join(dir, "gentle-shell-server.exe");
    copyFileSync(process.execPath, app);
    copyFileSync(process.execPath, server);
    const oldBytes = readFileSync(server);
    const newBytes = Buffer.concat([oldBytes, Buffer.from("NEW")]);
    const start = async () => {
      child = spawn(server, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
      await sleep(1000);
    };
    await body({ dir, app, server, oldBytes, newBytes, start });
  } finally {
    child?.kill();
    await sleep(500);
    rmSync(dir, { recursive: true, force: true });
  }
}

const win = { skip: process.platform !== "win32" };

test("the preflight is check-then-write: a late start leaves a mixed pair", win, () =>
  scenario(async ({ app, server, oldBytes, newBytes, start }) => {
    assert.equal(probe(app), "FREE");
    assert.equal(probe(server), "FREE"); // preflight passes: nothing is running yet
    await start(); // ...then the server starts before Setup copies it
    writeFileSync(app, newBytes); // Setup replaces the first exe: ok
    assert.throws(() => writeFileSync(server, newBytes), /EBUSY|EPERM|EACCES/); // and fails on the second
    assert.deepEqual(readFileSync(app), newBytes);
    assert.deepEqual(readFileSync(server), oldBytes); // mixed pair: new app + old server
  }));

test("a running exe can be renamed, so stage + swap with rollback (or a versioned folder) can avoid the mix", win, () =>
  scenario(async ({ dir, app, server, oldBytes, newBytes, start }) => {
    await start();
    const staged = join(dir, "gentle-shell-server.exe.new");
    writeFileSync(staged, newBytes);
    const old = join(dir, "gentle-shell-server.exe.old");
    renameSync(server, old); // allowed while it runs
    renameSync(staged, server);
    assert.deepEqual(readFileSync(server), newBytes);
    renameSync(server, staged); // rollback is possible too
    renameSync(old, server);
    assert.deepEqual(readFileSync(server), oldBytes);
    assert.ok(existsSync(app));
  }));
