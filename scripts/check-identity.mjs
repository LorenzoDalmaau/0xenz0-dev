// 0xenz0-dev identity guard (BRD-02, issue #21).
//
// The fork must never update itself from upstream's releases, nor share the
// upstream app's data or cache folders. A merge from upstream or a revert can
// bring either back silently; this script fails CI when it does.
//
// Rules (more are added per pull request, each in the commit it protects):
//   R1  no `Gentleman-Programming/gentle-shell-gpui` anywhere under
//       crates/app/src/features/app_update/ (the updater talks to the fork only).
//   R2  crates/app/src/features/app_update/mod.rs declares
//       `pub const ENABLED: bool = false;` and nothing in the updater sets it true.
//   R3  the app's data folder (shared/data_dir.rs) and cache folder
//       (features/alerts/sound.rs) are `0xenz0-dev-shell`, never `gentle-shell-gpui`.
//   R5  the executable is `0xenz0-dev-shell` (crates/app/Cargo.toml `[[bin]]`) and
//       the window's app id is `dev.0xenz0.shell` (app/mod.rs), never upstream's.
//
// Exceptions live in scripts/identity.allow.json: {path, rule, reason}, one file
// exempt from one rule. The updater folder can never be exempted: that path is
// fixed here, and an entry that tries fails the check.
//
// Run it with `node scripts/check-identity.mjs [ROOT]`; the tests pass a temp tree.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ALLOW_FILE = "scripts/identity.allow.json";
const UPDATER = "crates/app/src/features/app_update";
const UPDATER_MOD = `${UPDATER}/mod.rs`;
const UPSTREAM_REPO = /Gentleman-Programming\/gentle-shell-gpui/i;
const KILL_SWITCH = /^pub const ENABLED: bool = false;$/m;
const SWITCH_ON = /\bENABLED\s*:\s*bool\s*=\s*true\b/;
const OWN_FOLDER = '"0xenz0-dev-shell"';
const UPSTREAM_FOLDER = '"gentle-shell-gpui"';
const FOLDER_FILES = ["crates/app/src/shared/data_dir.rs", "crates/app/src/features/alerts/sound.rs"];
const BIN_MANIFEST = "crates/app/Cargo.toml";
const OWN_BIN = /^\[\[bin\]\]\r?\nname = "0xenz0-dev-shell"$/m;
const APP_MOD = "crates/app/src/app/mod.rs";
const OWN_APP_ID = 'app_id: Some("dev.0xenz0.shell"';
const UPSTREAM_APP_ID = "dev.gentle-shell.gpui";

const posix = (path) => path.split("\\").join("/");

function files(root, dir) {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((name) => {
    const path = join(abs, name);
    return statSync(path).isDirectory() ? files(root, relative(root, path)) : [posix(relative(root, path))];
  });
}

function readAllow(root, problems) {
  const path = join(root, ALLOW_FILE);
  if (!existsSync(path)) return [];
  const { exceptions = [] } = JSON.parse(readFileSync(path, "utf8"));
  return exceptions.filter((entry) => {
    const where = `${ALLOW_FILE}: ${JSON.stringify(entry)}`;
    if (!entry.path || !entry.rule || !entry.reason) {
      problems.push(`${where} needs path, rule and reason`);
      return false;
    }
    const target = posix(entry.path).replace(/^\.\//, "");
    if (target === UPDATER || target.startsWith(`${UPDATER}/`) || UPDATER.startsWith(target)) {
      problems.push(`${where} tries to exempt the updater, which can never be exempted`);
      return false;
    }
    return true;
  });
}

export function check(root) {
  const problems = [];
  const allow = readAllow(root, problems);
  const exempt = (path, rule) => allow.some((e) => e.rule === rule && posix(e.path) === path);
  const read = (path) => readFileSync(join(root, path), "utf8");

  // R1 and R2: the updater folder, never exemptible.
  for (const path of files(root, UPDATER)) {
    const text = read(path);
    text.split(/\r?\n/).forEach((line, i) => {
      if (UPSTREAM_REPO.test(line)) problems.push(`R1 ${path}:${i + 1}: the updater points at upstream's repository`);
      if (SWITCH_ON.test(line)) problems.push(`R2 ${path}:${i + 1}: the updater is switched on`);
    });
  }
  if (!existsSync(join(root, UPDATER_MOD)) || !KILL_SWITCH.test(read(UPDATER_MOD).replace(/\r/g, ""))) {
    problems.push(`R2 ${UPDATER_MOD}: missing \`pub const ENABLED: bool = false;\``);
  }

  // R3: own data and cache folders.
  for (const path of FOLDER_FILES) {
    if (exempt(path, "R3")) continue;
    if (!existsSync(join(root, path))) {
      problems.push(`R3 ${path}: file missing, cannot confirm the app's own folder`);
      continue;
    }
    const text = read(path);
    if (text.includes(UPSTREAM_FOLDER)) problems.push(`R3 ${path}: uses upstream's folder ${UPSTREAM_FOLDER}`);
    if (!text.includes(OWN_FOLDER)) problems.push(`R3 ${path}: does not use the app's own folder ${OWN_FOLDER}`);
  }

  // R5: own executable name and app id.
  if (!exempt(BIN_MANIFEST, "R5")) {
    if (!existsSync(join(root, BIN_MANIFEST)) || !OWN_BIN.test(read(BIN_MANIFEST))) {
      problems.push(`R5 ${BIN_MANIFEST}: the [[bin]] is not named "0xenz0-dev-shell"`);
    }
  }
  if (!exempt(APP_MOD, "R5")) {
    const text = existsSync(join(root, APP_MOD)) ? read(APP_MOD) : "";
    if (text.includes(UPSTREAM_APP_ID)) problems.push(`R5 ${APP_MOD}: uses upstream's app id ${UPSTREAM_APP_ID}`);
    if (!text.includes(OWN_APP_ID)) problems.push(`R5 ${APP_MOD}: the window's app id is not "dev.0xenz0.shell"`);
  }
  return problems;
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const problems = check(resolve(process.argv[2] ?? "."));
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    console.error(`\n${problems.length} identity problem(s). See docs/fork-identity.md.`);
    process.exit(1);
  }
  console.log("identity: ok (R1, R2, R3, R5)");
}
