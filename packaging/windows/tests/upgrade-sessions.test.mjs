// Evidence for the in-place upgrade design in installer.iss (issue #31, L14/L15). Pascal is NOT compiled or run
// here and Inno Setup is not used; two things are tested instead:
//   1. the cmd.exe command line that RunServerCommand builds is taken from installer.iss itself and run with the
//      real cmd.exe against a FAKE server script in a temp folder (paths with spaces, `&`, `^`, `!`, `%`): it must
//      set GENTLE_SHELL_SERVER_DIR for the child only, call only `status` or `list --json`, and capture stdout+stderr;
//   2. a model of the decisions (two-step session check, backup, post-install verification) with an in-memory file
//      system, to pin the intended behaviour. The model mirrors the Pascal by hand; the text checker (W12) ties the
//      Pascal to the same shape.
// No real server, installer or user folder is touched. Run: node --test packaging/windows/tests/upgrade-sessions.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ISS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "installer.iss"), "utf8").replace(/\r\n/g, "\n");
const win = { skip: process.platform !== "win32" };

/** The `Params := ...;` expression of RunServerCommand evaluated with the given variables. */
function params(vars) {
  const fn = ISS.match(/function RunServerCommand\(Command: string; var Listed: string\): Boolean;[\s\S]*?\nend;/)[0];
  const expr = fn.match(/Params := ([\s\S]*?);\n/)[1];
  return expr
    .split(/\s\+\s*(?=(?:'|[A-Za-z]))/)
    .map((part) => part.trim())
    .map((part) => (part.startsWith("'") ? part.slice(1, -1).replace(/''/g, "'") : vars[part]))
    .join("");
}

// --- 1. the real command line, a fake server ---------------------------------------------------------------
// command: what Setup passes ('status' or 'list --json'); mode: the fake server's batch lines; folder: name of the
// temp folder (special characters allowed on Windows).
function withFake(command, mode, body, folder = "upgrade sessions & ") {
  const dir = mkdtempSync(join(tmpdir(), folder));
  try {
    const state = join(dir, "state & dir");
    mkdirSync(state);
    const server = join(dir, "fake server.cmd");
    // Stands in for gentle-shell-server.exe: records its arguments and the variable it was started with, then
    // prints what the real commands print. It never touches a network or a real server.
    writeFileSync(
      server,
      ["@echo off", `set GENTLE_SHELL_SERVER_DIR> "${join(dir, "seen.txt")}"`, `echo ARGS=%*>> "${join(dir, "seen.txt")}"`, mode].join("\r\n"),
    );
    const out = join(dir, "out.txt");
    const result = spawnSync(
      process.env.ComSpec ?? "cmd.exe",
      [params({ StateFolder: state, ServerExePath: server, Command: command, SessionsOutFile: out })],
      { encoding: "utf8", windowsVerbatimArguments: true, env: { ...process.env, GENTLE_SHELL_SERVER_DIR: "SHOULD-BE-OVERRIDDEN" } },
    );
    const read = (f) => {
      try {
        return readFileSync(f, "utf8");
      } catch {
        return null;
      }
    };
    return body({ dir, state, out, seen: () => read(join(dir, "seen.txt")), output: () => read(out), result });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("status: the command sets the fork's state folder for the child, runs only `status`, and captures the output", win, () =>
  withFake("status", "echo running; endpoint C:\\x\\server.port; 0 session(s)", ({ state, output, seen, result }) => {
    assert.equal(result.status, 0, result.stderr);
    assert.equal(output().trim(), "running; endpoint C:\\x\\server.port; 0 session(s)");
    const s = seen();
    assert.ok(s.includes("GENTLE_SHELL_SERVER_DIR=" + state), s); // the variable the server resolves its state from, overridden
    assert.match(s, /ARGS=status\s*$/);
  }));

test("list --json: the same command line runs only `list --json` and captures its output", win, () =>
  withFake("list --json", "echo []", ({ output, seen, result }) => {
    assert.equal(result.status, 0, result.stderr);
    assert.equal(output().trim(), "[]");
    assert.match(seen(), /ARGS=list --json\s*$/);
  }));

test("stderr and a non-zero exit are captured too: the check cannot read an answer it was not given", win, () =>
  withFake("status", "echo cannot connect 1>&2\r\nexit /b 1", ({ output, result }) => {
    assert.equal(result.status, 1);
    assert.match(output(), /cannot connect/);
  }));

// `^` and `!` in a path are literal inside the quotes, and /V:OFF keeps `!` from expanding: the same single command
// runs. A `%` cannot be quoted for cmd.exe: the real cmd.exe expands it, so Setup must refuse before running anything
// (the guard in ActiveSessionsMessage; the model below mirrors it).
for (const command of ["status", "list --json"]) {
  for (const [label, folder] of [["caret", "up^grade^^ x"], ["bang", "up!grade! x!VAR!"], ["caret, bang and ampersand", "a^b!c&d"]]) {
    test("cmd.exe: a " + label + " in the fake server path still runs only `" + command + "`", win, () =>
      withFake(command, "echo not running (no server)", ({ output, seen, result }) => {
        assert.equal(result.status, 0, result.stderr + output());
        assert.equal(output().trim(), "not running (no server)");
        assert.equal(seen().match(/ARGS=(.*)\r?\n/)[1].trim(), command);
      }, folder));
  }
}

test("cmd.exe: a percent sign in the path is expanded by cmd.exe, so the Pascal refuses before any Exec", win, () => {
  assert.match(ISS, /if Pos\('%', ServerExePath \+ StateFolder \+ SessionsOutFile\) > 0 then\s+begin\s+Result := '[^']*percent sign/);
  withFake("status", "echo not running (no server)", ({ output, seen, result }) => {
    // %COMSPEC% became a path inside the path: the command does not run the intended fake server successfully.
    assert.ok(result.status !== 0 || !/ARGS=status/.test(seen() ?? ""), "cmd.exe ran the intended server");
    assert.doesNotMatch(output() ?? "", /^not running/);
  }, "pct %COMSPEC% x");
  assert.match(sessionCheck({ pathHasPercent: true, status: { output: "not running (x)" } }), /percent/);
});

// --- 2. the decision model ---------------------------------------------------------------------------------
/**
 * Mirrors ActiveSessionsMessage: '' to go on, otherwise the reason to refuse. Each step is
 * { started, code, readable, output }; `status` alone is never enough when a server answers, because the real
 * `status` can print `0 session(s)` with live sessions (it reads the first message, whatever its type).
 */
function sessionCheck({ serverExists = true, envSet = false, pathHasPercent = false, status, list }) {
  if (!serverExists) return "";
  if (envSet) return "refuse: could not check, unset GENTLE_SHELL_GPUI_DATA_DIR";
  if (pathHasPercent) return "refuse: percent sign";
  const run = (step) => {
    const { started = true, code = 0, readable = true, output = "" } = step ?? {};
    return started && code === 0 && readable ? output.trim() : null;
  };
  const first = run(status);
  if (first === null) return "refuse: could not check";
  if (first.startsWith("not running")) return "";
  if (!first.startsWith("running; endpoint ")) return "refuse: unreadable";
  const second = run(list);
  if (second === null) return "refuse: could not list";
  if (second === "[]") return "";
  return second.length > 1 && second[0] === "[" ? "refuse: open sessions" : "refuse: unreadable list";
}

test("session check: only 'not running', or a server whose `list --json` is exactly [], lets the upgrade go on", () => {
  assert.equal(sessionCheck({ serverExists: false, status: { output: "running; endpoint x; 3 session(s)" } }), ""); // no exe to run
  assert.equal(sessionCheck({ status: { output: "not running (no server runs here)\r\n" } }), ""); // also a stale server.port
  assert.equal(sessionCheck({ status: { output: "running; endpoint C:\\a; 0 session(s)" }, list: { output: "[]\r\n" } }), "");
  assert.match(sessionCheck({ envSet: true, status: { output: "not running" } }), /unset GENTLE_SHELL_GPUI_DATA_DIR/); // no guessing
});

test("session check: the verifier's case: status says 0 session(s) but list --json shows a live session -> refuse", () => {
  const live = { output: '[{"id":"s1","state":"idle","title":"t","cwd":"c"}]' };
  assert.equal(sessionCheck({ status: { output: "running; endpoint x; 0 session(s)" }, list: live }), "refuse: open sessions");
  assert.equal(sessionCheck({ status: { output: "running; endpoint x; 2 session(s)" }, list: live }), "refuse: open sessions");
});

test("session check: every failure of either step, or an unexpected answer, refuses", () => {
  const up = { output: "running; endpoint x; 0 session(s)" };
  assert.equal(sessionCheck({ status: { code: 1, output: "not running" } }), "refuse: could not check"); // exit code first
  assert.equal(sessionCheck({ status: { started: false } }), "refuse: could not check");
  assert.equal(sessionCheck({ status: { readable: false } }), "refuse: could not check");
  assert.equal(sessionCheck({ status: { output: "oops" } }), "refuse: unreadable");
  assert.equal(sessionCheck({ status: { output: "" } }), "refuse: unreadable");
  assert.equal(sessionCheck({ status: up, list: { code: 1, output: "[]" } }), "refuse: could not list");
  assert.equal(sessionCheck({ status: up, list: { started: false } }), "refuse: could not list");
  assert.equal(sessionCheck({ status: up, list: { readable: false } }), "refuse: could not list");
  assert.equal(sessionCheck({ status: up }), "refuse: unreadable list"); // empty output is not []
  assert.equal(sessionCheck({ status: up, list: { output: "[] x" } }), "refuse: open sessions");
  assert.equal(sessionCheck({ status: up, list: { output: "no server runs here" } }), "refuse: unreadable list");
});

/** In-memory file system for the backup / verify / restore model. */
function fs(files, { failRename = [], failCopy = [] } = {}) {
  const m = new Map(Object.entries(files));
  return {
    m,
    copy(from, to) {
      if (failCopy.includes(to) || !m.has(from)) return false;
      m.set(to, m.get(from));
      return true;
    },
    // a folder is the set of keys with its prefix
    rename(from, to) {
      if (failRename.includes(from + ">" + to)) return false;
      const keys = [...m.keys()].filter((k) => k === from || k.startsWith(from + "/"));
      if (!keys.length) return false;
      if ([...m.keys()].some((k) => k === to || k.startsWith(to + "/"))) return false;
      for (const k of keys) {
        m.set(to + k.slice(from.length), m.get(k));
        m.delete(k);
      }
      return true;
    },
    dirExists: (d) => [...m.keys()].some((k) => k.startsWith(d + "/")),
    delTree(d) {
      for (const k of [...m.keys()]) if (k.startsWith(d + "/")) m.delete(k);
    },
  };
}
const APP = "app/0xenz0-dev-shell.exe", SRV = "app/gentle-shell-server.exe", PA = "app/previous/0xenz0-dev-shell.exe", PS = "app/previous/gentle-shell-server.exe";

/**
 * Mirrors BackupCurrentPair: put an orphan previous.old back first, stage, move the older backup aside, swap,
 * put it back on failure; previous.old is deleted only while previous exists. Returns the model's flags.
 */
function backup(f) {
  const D = "app/previous", S = "app/previous.new", O = "app/previous.old";
  if (f.dirExists(O) && !f.dirExists(D) && !f.rename(O, D)) return { ok: false, saved: false };
  if (!f.m.has(APP) || !f.m.has(SRV)) return { ok: true, saved: false };
  const sha = { app: f.m.get(APP), srv: f.m.get(SRV) };
  f.delTree(S);
  if (f.dirExists(O) && f.dirExists(D)) f.delTree(O);
  if (!f.copy(APP, S + "/0xenz0-dev-shell.exe") || !f.copy(SRV, S + "/gentle-shell-server.exe")) return { ok: false, saved: false };
  if (f.m.get(S + "/0xenz0-dev-shell.exe") !== sha.app || f.m.get(S + "/gentle-shell-server.exe") !== sha.srv) return { ok: false, saved: false };
  if (f.dirExists(D) && !f.rename(D, O)) return { ok: false, saved: false };
  if (!f.rename(S, D)) {
    if (f.dirExists(O)) f.rename(O, D);
    return { ok: false, saved: false };
  }
  if (f.dirExists(D)) f.delTree(O);
  return { ok: true, saved: true, sha };
}
/** Mirrors the ssPostInstall check: the installed pair must equal the built one; else restore (and re-hash) the saved pair. */
function verify(f, saved, built, sha) {
  if (f.m.get(APP) === built.app && f.m.get(SRV) === built.srv) return { failed: false, launch: true };
  const restored = saved && f.copy(PA, APP) && f.copy(PS, SRV) && f.m.get(APP) === sha.app && f.m.get(SRV) === sha.srv;
  return { failed: true, restored, launch: false, claim: restored ? "restored" : saved ? "manual" : "none" };
}
const built = { app: "app v2", srv: "srv v2" };

test("backup copies the current pair and replaces an older backup; user data is never involved", () => {
  const f = fs({ [APP]: "app v1", [SRV]: "srv v1", [PA]: "app v0", [PS]: "srv v0", "data/conversations.db": "keep" });
  assert.equal(backup(f).saved, true);
  assert.equal(f.m.get(PA), "app v1");
  assert.equal(f.m.get(PS), "srv v1");
  assert.deepEqual([...f.m.keys()].filter((k) => k.startsWith("app/previous")).sort(), [PA, PS].sort());
  assert.equal(f.m.get("data/conversations.db"), "keep");
});

test("a fresh install, or an install with a missing exe, makes no backup and trusts no older one", () => {
  assert.deepEqual(backup(fs({})), { ok: true, saved: false });
  const f = fs({ [APP]: "app v1", [PA]: "app v0", [PS]: "srv v0" });
  const b = backup(f);
  assert.equal(b.saved, false);
  assert.equal(f.m.get(PA), "app v0"); // untouched
  f.m.delete(APP); // the older pair is not used to repair a pair this run did not save
  assert.equal(verify(f, b.saved, built, b.sha).restored, false);
});

test("a failed backup step refuses and leaves the earlier backup intact", () => {
  const files = { [APP]: "app v1", [SRV]: "srv v1", [PA]: "app v0", [PS]: "srv v0" };
  let f = fs(files, { failCopy: ["app/previous.new/gentle-shell-server.exe"] }); // the second copy fails
  assert.equal(backup(f).ok, false);
  assert.equal(f.m.get(PA), "app v0");
  assert.equal(f.m.get(PS), "srv v0");
  f = fs(files, { failRename: ["app/previous>app/previous.old"] }); // the older backup cannot be moved aside
  assert.equal(backup(f).ok, false);
  assert.equal(f.m.get(PA), "app v0");
  assert.equal(f.m.get(PS), "srv v0");
  f = fs(files, { failRename: ["app/previous.new>app/previous"] }); // the staged pair cannot be moved in: the older one comes back
  assert.equal(backup(f).ok, false);
  assert.equal(f.m.get(PA), "app v0");
  assert.equal(f.m.get(PS), "srv v0");
  assert.equal(f.dirExists("app/previous.old"), false);
});

test("the verifier's case: previous absent, previous.old present, staging copy fails -> an old pair still exists", () => {
  const f = fs(
    { [APP]: "app v1", [SRV]: "srv v1", "app/previous.old/0xenz0-dev-shell.exe": "app v0", "app/previous.old/gentle-shell-server.exe": "srv v0" },
    { failCopy: ["app/previous.new/0xenz0-dev-shell.exe"] },
  );
  assert.equal(backup(f).ok, false);
  assert.equal(f.m.get(PA), "app v0"); // the orphan was put back as previous, not deleted
  assert.equal(f.m.get(PS), "srv v0");
  assert.equal(f.dirExists("app/previous.old"), false);
  // and when it cannot be put back, nothing is deleted
  const g = fs(
    { [APP]: "app v1", [SRV]: "srv v1", "app/previous.old/0xenz0-dev-shell.exe": "app v0", "app/previous.old/gentle-shell-server.exe": "srv v0" },
    { failRename: ["app/previous.old>app/previous"] },
  );
  assert.equal(backup(g).ok, false);
  assert.equal(g.m.get("app/previous.old/0xenz0-dev-shell.exe"), "app v0");
  assert.equal(g.m.get("app/previous.old/gentle-shell-server.exe"), "srv v0");
});

test("a stale previous.old next to a live previous is dropped, never the live one", () => {
  const f = fs({ [APP]: "app v1", [SRV]: "srv v1", [PA]: "app v0", [PS]: "srv v0", "app/previous.old/0xenz0-dev-shell.exe": "stale" });
  assert.equal(backup(f).saved, true);
  assert.equal(f.dirExists("app/previous.old"), false);
  assert.equal(f.m.get(PA), "app v1");
});

test("verification: only the built pair is success; a missing, empty or mixed pair restores the saved pair and skips the launch", () => {
  assert.deepEqual(verify(fs({ [APP]: "app v2", [SRV]: "srv v2" }), true, built, {}), { failed: false, launch: true });
  const base = { [APP]: "app v2", [SRV]: "srv v2", [PA]: "app v1", [PS]: "srv v1" };
  const sha = { app: "app v1", srv: "srv v1" };
  const missing = fs({ [APP]: "app v2", [PA]: "app v1", [PS]: "srv v1" });
  assert.deepEqual(verify(missing, true, built, sha), { failed: true, restored: true, launch: false, claim: "restored" });
  assert.equal(missing.m.get(APP), "app v1");
  assert.equal(missing.m.get(SRV), "srv v1");
  // mixed pair: one exe was left old by an ignored or failed copy; both files exist and are non-empty
  const mixed = fs({ ...base, [SRV]: "srv v1" });
  assert.deepEqual(verify(mixed, true, built, sha), { failed: true, restored: true, launch: false, claim: "restored" });
  assert.equal(mixed.m.get(APP), "app v1");
  assert.equal(mixed.m.get(SRV), "srv v1");
  // a restore that does not give back the recorded pair is not claimed
  const corrupt = fs({ [APP]: "app v2", [PA]: "tampered", [PS]: "srv v1" });
  assert.equal(verify(corrupt, true, built, sha).claim, "manual");
});

test("a fresh install with a hash mismatch claims no restore", () => {
  const f = fs({ [APP]: "app v2", [SRV]: "srv v1" });
  assert.deepEqual(verify(f, false, built, undefined), { failed: true, restored: false, launch: false, claim: "none" });
});
