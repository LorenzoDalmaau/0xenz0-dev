// Tests for scripts/check-identity.mjs. Run with `node --test scripts/check-identity.test.mjs`.
// Each test builds a tiny project in a temp directory and runs the script on it.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "check-identity.mjs");
const made = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const MOD = "crates/app/src/features/app_update/mod.rs";
const NETWORK = "crates/app/src/features/app_update/network.rs";
const DATA = "crates/app/src/shared/data_dir.rs";
const SOUND = "crates/app/src/features/alerts/sound.rs";
const MANIFEST = "crates/app/Cargo.toml";
const APP = "crates/app/src/app/mod.rs";

const CLEAN = {
  [MOD]:
    'pub const ENABLED: bool = false;\r\npub const RELEASES_URL: &str = "https://github.com/LorenzoDalmaau/0xenz0-dev/releases";\r\n',
  [NETWORK]: 'const LATEST_API: &str = "https://api.github.com/repos/LorenzoDalmaau/0xenz0-dev/releases/latest";\n',
  [DATA]: '_ => dirs::data_dir().map(|dir| dir.join("0xenz0-dev-shell")),\n',
  [SOUND]: 'let dir = dirs::cache_dir()?.join("0xenz0-dev-shell").join("sounds");\n',
  [MANIFEST]: '[package]\r\nname = "gentle-shell-gpui"\r\n\r\n[[bin]]\r\nname = "0xenz0-dev-shell"\r\npath = "src/main.rs"\r\n',
  [APP]: '            app_id: Some("dev.0xenz0.shell".into()),\n',
};

/** A clean project with `changes` applied (a `null` value removes the file), and an allow list. */
function project(changes = {}, exceptions = []) {
  const root = mkdtempSync(join(tmpdir(), "check-identity-"));
  made.push(root);
  const files = { ...CLEAN, ...changes, "scripts/identity.allow.json": JSON.stringify({ exceptions }) };
  for (const [path, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

function run(root) {
  const out = spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });
  return { code: out.status, err: out.stderr };
}

function fails(root, pattern) {
  const { code, err } = run(root);
  assert.equal(code, 1, err);
  assert.match(err, pattern);
}

// Positive cases.

test("a clean tree passes", () => {
  assert.equal(run(project()).code, 0);
});

test("upstream outside the updater passes: About's UPSTREAM link, upstream-sync, the frozen v1 launcher", () => {
  const root = project({
    "crates/app/src/features/settings/pages/about.rs":
      'const UPSTREAM: &str = "https://github.com/Gentleman-Programming/gentle-shell-gpui";\n',
    ".github/workflows/upstream-sync.yml": "git fetch https://github.com/Gentleman-Programming/gentle-shell-gpui.git\n",
    "packaging/linux/launcher-v1.desktop": "Exec=gentle-shell-gpui\n",
  });
  assert.equal(run(root).code, 0);
});

test("the real repository passes", () => {
  assert.equal(run(join(HERE, "..")).code, 0);
});

// Negative cases.

test("R1: upstream's API in the updater fails, with file and line", () => {
  fails(
    project({
      [NETWORK]: 'x\nconst LATEST_API: &str = "https://api.github.com/repos/Gentleman-Programming/gentle-shell-gpui/releases/latest";\n',
    }),
    /R1 crates\/app\/src\/features\/app_update\/network\.rs:2/,
  );
});

test("R1: upstream's releases page in any updater file fails, whatever the case", () => {
  fails(
    project({ "crates/app/src/features/app_update/release.rs": "// github.com/gentleman-programming/GENTLE-SHELL-GPUI\n" }),
    /R1 .*release\.rs:1/,
  );
});

test("R2: the switch turned on fails", () => {
  fails(project({ [MOD]: "pub const ENABLED: bool = true;\n" }), /R2 .*mod\.rs:1: the updater is switched on/);
});

test("R2: a second switch set true elsewhere in the updater fails", () => {
  fails(project({ "crates/app/src/features/app_update/cache.rs": "const ENABLED : bool=true;\n" }), /R2 .*cache\.rs:1/);
});

test("R2: the switch removed, or the updater's mod.rs deleted, fails", () => {
  fails(project({ [MOD]: "pub const CURRENT: &str = \"0.1\";\n" }), /R2 .*missing `pub const ENABLED: bool = false;`/);
  fails(project({ [MOD]: null }), /R2 .*missing/);
});

test("R3: upstream's data folder fails", () => {
  fails(
    project({ [DATA]: '_ => dirs::data_dir().map(|dir| dir.join("gentle-shell-gpui")),\n' }),
    /R3 crates\/app\/src\/shared\/data_dir\.rs: uses upstream's folder/,
  );
});

test("R3: upstream's cache folder fails", () => {
  fails(
    project({ [SOUND]: 'let dir = dirs::cache_dir()?.join("gentle-shell-gpui").join("sounds");\n' }),
    /R3 .*sound\.rs: uses upstream's folder/,
  );
});

test("R3: a deleted folder file fails instead of passing unseen", () => {
  fails(project({ [SOUND]: null }), /R3 .*sound\.rs: file missing/);
});

test("R5: upstream's executable name fails", () => {
  fails(
    project({ [MANIFEST]: '[package]\nname = "gentle-shell-gpui"\n\n[[bin]]\nname = "gentle-shell-gpui"\n' }),
    /R5 crates\/app\/Cargo\.toml: the \[\[bin\]\] is not named "0xenz0-dev-shell"/,
  );
});

test("R5: upstream's app id fails", () => {
  fails(
    project({ [APP]: '            app_id: Some("dev.gentle-shell.gpui".into()),\n' }),
    /R5 crates\/app\/src\/app\/mod\.rs: uses upstream's app id/,
  );
});

test("R5: a deleted manifest or app module fails instead of passing unseen", () => {
  fails(project({ [MANIFEST]: null }), /R5 .*Cargo\.toml/);
  fails(project({ [APP]: null }), /R5 .*app\/mod\.rs: the window's app id/);
});

test("allow list: an entry covering the updater fails, and does not hide R1", () => {
  const root = project(
    { [NETWORK]: "// Gentleman-Programming/gentle-shell-gpui\n" },
    [{ path: "crates/app/src/features/app_update/network.rs", rule: "R1", reason: "try" }],
  );
  fails(root, /can never be exempted/);
  fails(root, /R1 .*network\.rs:1/);
});

test("allow list: a parent folder of the updater cannot be exempted either", () => {
  fails(project({}, [{ path: "crates/app/src", rule: "R2", reason: "try" }]), /can never be exempted/);
});

test("allow list: an entry without a reason fails", () => {
  fails(project({}, [{ path: DATA, rule: "R3" }]), /needs path, rule and reason/);
});
