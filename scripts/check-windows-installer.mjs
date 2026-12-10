// 0xenz0-dev Windows installer guard (issue #31, spec S3-S5 and S8).
//
// packaging/windows/installer.iss comes from upstream. A merge from upstream
// can bring its identity back silently; this script fails CI when it does.
// It reads the script as text (Inno Setup is not needed), so it proves the
// rules below, not that the installer builds or installs: that needs ISCC and
// a disposable Windows machine.
//
// Rules (comment lines, starting with `;` or `rem`, are ignored by W1-W9):
//   W1  AppId is a GUID of our own, never upstream's.
//   W2  product name, install folder and shortcuts say 0xenz0-dev; the words
//       "Gentle Shell" and upstream's repository never appear outside comments.
//   W3  the app executable is 0xenz0-dev-shell.exe everywhere (installer and
//       gsd.cmd), never gentle-shell-gpui.exe.
//   W4  the adjacent server is installed from {#ServerExe} and never stopped or killed by Setup (ownership by {app} cannot be proven);
//       the user is told to close it (UpdateReadyMemo).
//   W5  per-user, Windows x64 only: lowest privileges, {localappdata}\Programs,
//       x64compatible, nothing under Program Files or HKLM.
//   W6  the version is an input: AppVersion is required and used in
//       AppVersion and in the output name `0xenz0-dev-v<version>-windows-x64-setup`.
//   W7  install and uninstall delete only `{app}\*.old` files and the exact recovery pair
//       `{app}\previous{,.new,.old}\{0xenz0-dev-shell,gentle-shell-server}.exe` (plus those empty folders, exact names): never user data.
//   W8  PATH: {app}\bin is added once to the user PATH and removed on uninstall
//       only when a marker proves this installation added it.
//   W9  no machine-specific absolute paths, credentials or auth files.
//   W10 upstream attribution stays in a comment of installer.iss.
//   W11 Setup never closes applications nor restarts Windows (CloseApplications=no, no
//       restartreplace); install and uninstall refuse before any file change when the
//       app or server exe inside {app} is in use, through AppFileInUse (exclusive open
//       of the existing file, handle closed). Text only: Inno was not run.
//
//   W12 in-place upgrade (issue #31, L14/L15): a previous install is the same AppId's uninstall key
//       or an exe in {app}; the only Exec (RunServerCommand) runs the existing server's read-only `status` and, if a server answers, `list --json`
//       (fork state folder, refused when GENTLE_SHELL_GPUI_DATA_DIR is set or a path has `%`, output in
//       {tmp}, success only on `not running...` (exit 0) or `running; endpoint ...` followed by `list --json` printing exactly `[]` (exit 0));
//       PrepareToInstall runs in-use probe, session check, then the backup of the exe pair into
//       {app}\previous (staged, swapped with every step checked, no user data); ssPostInstall checks the
//       installed pair is the built one (SHA-256 from the preprocessor) and else restores the saved
//       pair, failing Setup with a non-zero exit code; [Code] deletes/renames nothing else and imports
//       only CreateFileW/CloseHandle; the recovery step is in UpdateReadyMemo and the finish page. Text only.
//
//   W13 the CI workflow .github/workflows/windows-installer.yml stays safe (text only): no pull_request_target,
//       one top-level `permissions: contents: read` and no other permissions, every `uses:` pinned to a full
//       commit SHA, no release/tag/push tooling or secrets, artifacts uploaded only by the manual build-product job
//       (needs installer-qa, 14 days retention), timeout-minutes on every job, windows-latest, concurrency with
//       cancel-in-progress, and Inno Setup >= 6.4 installed only from a version and SHA-256 pinned in the
//       workflow and verified before it runs (ensure-inno-setup.ps1 fails closed on a mismatch).
//   W15 UpdateReadyMemo keeps Inno's documented parameter names; a keyword such as Type there stops ISCC.
//   W14 packaging/windows/NOTICE.txt is installed to {app}\NOTICE.txt and keeps the attribution: the upstream
//       trademark notice quoted verbatim, the upstream commit, the three bundled MIT holders, option-ext MPL-2.0,
//       CREDITS.md, and no copyright line for anyone else (never the maintainer).
//
// Run it with `node scripts/check-windows-installer.mjs [ROOT]`; the tests pass a temp tree.

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ISS = "packaging/windows/installer.iss";
export const GSD = "packaging/windows/gsd.cmd";
export const NOTICE = "packaging/windows/NOTICE.txt";
export const WORKFLOW = ".github/workflows/windows-installer.yml";
export const ENSURE_INNO = "packaging/windows/tests/ensure-inno-setup.ps1";
const UPSTREAM_APP_ID = "EA8317C7-3FC6-4F38-B4D6-C32357A71260";
const GUID = /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/i;
const UPSTREAM_EXE = /gentle-shell-gpui\.exe/i;
const UPSTREAM_REPO = /Gentleman-Programming\/gentle-shell-gpui/i;
const OWN_EXE = "0xenz0-dev-shell.exe";
const SERVER = "gentle-shell-server.exe";
const ABSOLUTE = /(^|[^A-Za-z{])[A-Za-z]:[\\/]|\\Users\\|\/home\/|\/Users\//;
const SECRET = /\bauth\.js|\.env\b|token|api[_-]?key|credential|tailscale/i;

/** Lines that are not comments, as [number, text]. */
function code(text, comment) {
  return text
    .split(/\r?\n/)
    .map((line, i) => [i + 1, line])
    .filter(([, line]) => !comment.test(line));
}

const setup = (lines, key) => lines.find(([, line]) => line.startsWith(`${key}=`))?.[1].slice(key.length + 1);

export function check(root) {
  const problems = [];
  const add = (rule, where, message) => problems.push(`${rule} ${where}: ${message}`);
  const issPath = join(root, ISS);
  if (!existsSync(issPath)) return [`W1 ${ISS}: file missing, cannot confirm the installer identity`];
  const iss = readFileSync(issPath, "utf8");
  const lines = code(iss, /^\s*(;|\/\/|$)/);
  const body = lines.map(([, line]) => line).join("\n");
  const at = (n) => `${ISS}:${n}`;
  const gsdText = existsSync(join(root, GSD)) ? readFileSync(join(root, GSD), "utf8") : null;
  // gsd.cmd's first `rem` line is the marker the app uses to recognise its own shim: not checked.
  const gsd = gsdText === null ? [] : code(gsdText, /^\s*(rem\b|$)/i);

  // W1
  const appId = setup(lines, "AppId")?.replace(/^\{\{/, "").replace(/\}$/, "");
  if (!appId || !GUID.test(appId)) add("W1", ISS, "AppId is missing or not a GUID");
  else if (appId.toUpperCase() === UPSTREAM_APP_ID) add("W1", ISS, "AppId is upstream's");

  // W2
  for (const [n, line] of lines) {
    if (/Gentle Shell/i.test(line)) add("W2", at(n), "upstream product name outside a comment");
    if (UPSTREAM_REPO.test(line)) add("W2", at(n), "upstream's repository outside a comment");
  }
  if (setup(lines, "AppName") !== "0xenz0-dev") add("W2", ISS, 'AppName is not "0xenz0-dev"');
  if (setup(lines, "UninstallDisplayName") !== "0xenz0-dev") add("W2", ISS, 'UninstallDisplayName is not "0xenz0-dev"');
  if (setup(lines, "DefaultDirName") !== "{localappdata}\\Programs\\0xenz0-dev") {
    add("W2", ISS, "DefaultDirName is not {localappdata}\\Programs\\0xenz0-dev");
  }
  if (!/^Name: "\{autoprograms\}\\0xenz0-dev"/m.test(body)) add("W2", ISS, "no 0xenz0-dev Start menu shortcut");

  // W3
  for (const [n, line] of lines) if (UPSTREAM_EXE.test(line)) add("W3", at(n), "upstream's executable name");
  if (!body.includes('Source: "{#SourceExe}"; DestDir: "{app}"')) add("W3", ISS, "the app executable is not installed into {app}");
  if (setup(lines, "UninstallDisplayIcon") !== `{app}\\${OWN_EXE}`) add("W3", ISS, `UninstallDisplayIcon is not {app}\\${OWN_EXE}`);
  if (!/^Filename: "\{app\}\\0xenz0-dev-shell\.exe"; Description/m.test(body)) add("W3", ISS, `[Run] does not launch ${OWN_EXE}`);
  if (!body.includes(`Name: "{app}\\${OWN_EXE}.old"`)) add("W3", ISS, `no cleanup of ${OWN_EXE}.old`);
  if (gsdText === null) add("W3", GSD, "file missing");
  else {
    for (const [n, line] of gsd) if (UPSTREAM_EXE.test(line)) add("W3", `${GSD}:${n}`, "upstream's executable name");
    if (!gsd.some(([, line]) => line.includes(`\\${OWN_EXE}`))) add("W3", GSD, `does not run ${OWN_EXE}`);
  }

  // W4
  if (!/^Source: "\{#ServerExe\}"; DestDir: "\{app\}"; Flags: ignoreversion$/m.test(body)) {
    add("W4", ISS, "the server is not installed from {#ServerExe} into {app} (with no BeforeInstall hook)");
  }
  // Ownership of a running server by {app} cannot be proven from Setup: it must never stop or kill anything.
  // The one exception is the read-only session check (W12): a single Exec, inside RunServerCommand, called only
  // with the literals 'status' and 'list --json' (in that order, from ActiveSessionsMessage); GENTLE_SHELL_SERVER_DIR only
  // there (through cmd.exe's set) and GENTLE_SHELL_GPUI_DATA_DIR only read with GetEnv.
  const sessions = body.match(/function ActiveSessionsMessage: String;[\s\S]*?\nend;/)?.[0] ?? "";
  const runner = body.match(/function RunServerCommand\(Command: string; var Listed: string\): Boolean;[\s\S]*?\nend;/)?.[0] ?? "";
  const outside = body.replace(sessions, "").replace(runner, "").replace(/\[Run\]\nFilename: "\{app\}\\0xenz0-dev-shell\.exe"[^\n]*\n/, "");
  const params = runner.match(/Params := [\s\S]*?;\n/)?.[0] ?? "";
  const calls = [...body.matchAll(/RunServerCommand\(([^)]*)\)/g)].map((m) => m[1]);
  const getenv = (body.match(/GENTLE_SHELL_GPUI_DATA_DIR/g) ?? []).length;
  if (
    /StopServer|\bExec\(|ShellExec|SetEnvironmentVariable|GENTLE_SHELL_(SERVER|GPUI)|taskkill|\bsc\b|\[UninstallRun\]|\[Run\][\s\S]*Parameters: "stop"|ExecAs|ExecAnd|ExecWith/i.test(outside.replace(/'GENTLE_SHELL_GPUI_DATA_DIR is set[^']*'/, "")) ||
    (body.match(/\bExec\(/g) ?? []).length !== 1 ||
    !runner.includes("Exec(ExpandConstant('{cmd}'), Params,") ||
    // calls: the definition, then exactly status and list --json, both from ActiveSessionsMessage
    JSON.stringify(calls) !== JSON.stringify(["Command: string; var Listed: string", "'status', Listed", "'list --json', Listed"]) ||
    !sessions.includes("RunServerCommand('status', Listed)") || !sessions.includes("RunServerCommand('list --json', Listed)") ||
    !params.includes("'\" ' + Command + ' > \"' + SessionsOutFile + '\" 2>&1\"';") ||
    /\b(stop|start|kill|taskkill|restart)\b|&\s*"?\w|\|/i.test(params.replace(/ && "' \+ ServerExePath/, "").replace(/ 2>&1/, "")) ||
    getenv < 1
  ) {
    add("W4", ISS, "Setup must not stop, kill or run the server (no StopServer, Exec, environment override or UninstallRun); the only Exec is in RunServerCommand and runs only the read-only status and list --json");
  }
  if (!/^#ifndef ServerExe\s*\r?\n\s*#error ServerExe is required/m.test(iss)) add("W4", ISS, "ServerExe is not required with #ifndef/#error (the installed pair and its SHA-256 need it)");
  if (!/function UpdateReadyMemo[\s\S]*close 0xenz0-dev and its background server[\s\S]*Setup will not close or stop any process/.test(body)) {
    add("W4", ISS, "UpdateReadyMemo must tell the user to close 0xenz0-dev and its server explicitly");
  }

  // W5
  if (setup(lines, "PrivilegesRequired") !== "lowest") add("W5", ISS, "PrivilegesRequired is not lowest");
  if (setup(lines, "ArchitecturesAllowed") !== "x64compatible") add("W5", ISS, "ArchitecturesAllowed is not x64compatible");
  if (setup(lines, "ArchitecturesInstallIn64BitMode") !== "x64compatible") {
    add("W5", ISS, "ArchitecturesInstallIn64BitMode is not x64compatible");
  }
  for (const [n, line] of lines) {
    const machineWide = /\{(pf|pf32|pf64|autopf|commonpf|cf|sys|win|commonappdata)\b/i.test(line);
    if (machineWide || /\bHKLM\b|\bHKEY_LOCAL_MACHINE\b|\bHKCR\b/i.test(line) || /^Root:\s*HK(?!CU)/i.test(line)) {
      add("W5", at(n), "machine-wide location or hive");
    }
  }

  // W6
  if (!/^#ifndef AppVersion\s*\r?\n\s*#error/m.test(iss)) add("W6", ISS, "AppVersion is not required with #ifndef/#error");
  if (setup(lines, "AppVersion") !== "{#AppVersion}") add("W6", ISS, "AppVersion is not {#AppVersion}");
  if (setup(lines, "OutputBaseFilename") !== "0xenz0-dev-v{#AppVersion}-windows-x64-setup") {
    add("W6", ISS, "OutputBaseFilename is not 0xenz0-dev-v{#AppVersion}-windows-x64-setup");
  }
  if (/^#define\s+AppVersion/m.test(iss)) add("W6", ISS, "AppVersion is hard-coded");

  // W7: only {app}\*.old files may be deleted.
  const section = /^\[(InstallDelete|UninstallDelete)\]\r?\n((?:(?!\[).*\r?\n?)*)/gm;
  for (const [, , entries] of iss.matchAll(section)) {
    for (const entry of entries.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith(";"))) {
      const recovery = /^(Type: files; Name: "\{app\}\\previous(\.new|\.old)?\\(0xenz0-dev-shell|gentle-shell-server)\.exe"|Type: dirifempty; Name: "\{app\}\\previous(\.new|\.old)?")$/;
      if (!/^Type: files; Name: "\{app\}\\[^\\"*?]+\.old"$/.test(entry) && !recovery.test(entry)) add("W7", ISS, `deletes more than {app}\\*.old: ${entry}`);
    }
  }
  if (/^\[Dirs\]/m.test(iss)) add("W7", ISS, "[Dirs] section: the installer must not manage data folders");

  // W8
  const pathEntry =
    /^Root: HKCU; Subkey: "Environment"; ValueType: expandsz; ValueName: "Path"; ValueData: "\{code:AppendedPath\}"; Flags: preservestringtype; Check: NeedsAddPath\(ExpandConstant\('\{app\}\\bin'\)\)$/m;
  if (!pathEntry.test(body)) add("W8", ISS, "the PATH entry must be {code:AppendedPath} with Flags: preservestringtype and Check: NeedsAddPath (type preserved, appended once)");
  if (!/CurUninstallStepChanged[\s\S]*RegWriteStringValue\(HKCU, 'Environment', 'Path'/.test(body)) {
    add("W8", ISS, "uninstall does not remove {app}\\bin from the user PATH");
  }
  // Type, existence and value of PATH: never forced to REG_EXPAND_SZ, never created or deleted without proof.
  if (/\{olddata\}|RegWriteExpandStringValue/.test(body)) {
    add("W8", ISS, "PATH must never use {olddata} or RegWriteExpandStringValue (never RegWriteExpandStringValue: it forces REG_EXPAND_SZ)");
  }
  const created = /^Root: HKCU; Subkey: "Software\\0xenz0-dev"; ValueType: string; ValueName: "PathValueCreatedByInstaller"; ValueData: "1"; Flags: uninsdeletevalue uninsdeletekeyifempty; Check: PathValueIsAbsent$/m;
  const createdAt = body.search(created);
  if (createdAt < 0 || createdAt > body.search(/ValueName: "Path"/) || !/function PathValueIsAbsent: Boolean;\s+begin\s+Result := not RegValueExists\(HKCU, 'Environment', 'Path'\);\s+end;/.test(body)) {
    add("W8", ISS, "a marker must record, before the PATH entry, that the installer created the Path value (PathValueCreatedByInstaller, Check: PathValueIsAbsent)");
  }
  const needs = body.match(/function NeedsAddPath[\s\S]*?\nend;/)?.[0] ?? "";
  if (
    !/Result := False;\s+if RegValueExists\(HKCU, 'Environment', 'Path'\) then/.test(needs) ||
    !/if not RegQueryStringValue\(HKCU, 'Environment', 'Path', Path\) then\s+exit;/.test(needs) ||
    !/else\s+Result := True;/.test(needs)
  ) {
    add("W8", ISS, "NeedsAddPath must fail closed: an existing Path that cannot be read as a string is left alone");
  }
  const appended = body.match(/function AppendedPath[\s\S]*?\nend;/)?.[0] ?? "";
  if (!/if Path = '' then\s+Result := ExpandConstant\('\{app\}\\bin'\)\s+else\s+Result := Path \+ ';' \+ ExpandConstant\('\{app\}\\bin'\);/.test(appended)) {
    add("W8", ISS, "AppendedPath must give the existing value, ';' and the entry, or the entry alone when empty");
  }
  const un = body.match(/procedure CurUninstallStepChanged[\s\S]*?\nend;/)?.[0] ?? "";
  const deletes = [...un.matchAll(/RegDeleteValue\(([^)]*)\)/g)].map((m) => m[1]);
  if (
    deletes.length !== 1 ||
    deletes[0] !== "HKCU, 'Environment', 'Path'" ||
    !/if \(NewPath = ''\) and \(Created = '1'\) then\s+RegDeleteValue\(HKCU, 'Environment', 'Path'\)\s+else\s+RegWriteStringValue\(HKCU, 'Environment', 'Path', NewPath\);/.test(un) ||
    !/if NewPath = Path then\s+exit;/.test(un) ||
    !/if not RegQueryStringValue\(HKCU, 'Environment', 'Path', Path\) then\s+exit;/.test(un)
  ) {
    add("W8", ISS, "uninstall must fail closed, write nothing when unchanged, and delete the value only when the installer created it and nothing else is left (the delete rule)");
  }
  // Only an entry this installation recorded adding is removed; a preexisting one stays.
  const marker = /^Root: HKCU; Subkey: "Software\\0xenz0-dev"; ValueType: string; ValueName: "PathEntryAddedByInstaller"; ValueData: "\{app\}\\bin"; Flags: uninsdeletevalue uninsdeletekeyifempty; Check: NeedsAddPath\(ExpandConstant\('\{app\}\\bin'\)\)$/m;
  const markerAt = body.search(marker);
  const pathAt = body.search(/ValueName: "Path"/);
  if (markerAt < 0 || pathAt < 0 || markerAt > pathAt) {
    add("W8", ISS, "the PATH entry must be preceded by a marker recording that this installation added it");
  }
  const uninstallBody = body.match(/procedure CurUninstallStepChanged[\s\S]*?\nend;/)?.[0] ?? "";
  const gate = uninstallBody.search(/RegQueryStringValue\(HKCU, 'Software\\0xenz0-dev', 'PathEntryAddedByInstaller', Added\)/);
  const compare = uninstallBody.search(/CompareText\(Added, ExpandConstant\('\{app\}\\bin'\)\) <> 0 then\s+exit;/);
  const write = uninstallBody.indexOf("RegWriteStringValue");
  if (gate < 0 || compare < gate || write < compare) {
    add("W8", ISS, "uninstall must remove {app}\\bin from PATH only after finding the installer's own marker for it");
  }
  // Only the first whole `;`-delimited entry equal to {app}\bin; later copies and all other entries untouched.
  const remove = body.match(/function RemovePathEntry[\s\S]*?\nend;/)?.[0] ?? "";
  if (
    !remove.includes("Key := ';' + Uppercase(Entry) + ';';") ||
    !/if P > 0 then\s+Delete\(Result, P, Length\(Entry\) \+ 1\);/.test(remove) ||
    /while/.test(remove) ||
    !/RemovePathEntry\(Path, ExpandConstant\('\{app\}\\bin'\)\)/.test(body) ||
    /Delete\(Path/.test(body)
  ) {
    add("W8", ISS, "PATH removal must drop only the first whole {app}\\bin entry (RemovePathEntry), leaving later duplicates");
  }
  if (setup(lines, "ChangesEnvironment") !== "yes") add("W8", ISS, "ChangesEnvironment is not yes");

  // W9
  for (const [n, line] of lines) {
    if (ABSOLUTE.test(line.replace(/\{[a-z#]+[^}]*\}/gi, ""))) add("W9", at(n), "machine-specific absolute path");
    if (SECRET.test(line)) add("W9", at(n), "credential, auth file or Tailscale identity");
  }
  for (const [n, line] of gsd) if (ABSOLUTE.test(line)) add("W9", `${GSD}:${n}`, "machine-specific absolute path");

  // W10
  const comments = iss.split(/\r?\n/).filter((l) => l.trim().startsWith(";")).join("\n");
  if (!/Gentle Shell/.test(comments) || !/Gentleman-Programming/.test(comments)) {
    add("W10", ISS, "the upstream attribution comment (Gentle Shell, Gentleman-Programming) is missing");
  }

  // W11
  if (setup(lines, "CloseApplications") !== "no") add("W11", ISS, "CloseApplications is not no (Restart Manager would close applications, silently when Setup is silent)");
  if (setup(lines, "RestartApplications") !== "no") add("W11", ISS, "RestartApplications is not no");
  if (setup(lines, "RestartIfNeededByRun") !== "no") add("W11", ISS, "RestartIfNeededByRun is not no");
  if (setup(lines, "AlwaysRestart") === "yes" || /restartreplace|uninsrestartdelete|\bsharedfile\b/i.test(body)) {
    add("W11", ISS, "a restart or restart-time replace/delete is requested (restartreplace, uninsrestartdelete, AlwaysRestart)");
  }
  for (const fn of ["NeedRestart", "UninstallNeedRestart"]) {
    const m = body.match(new RegExp(`function ${fn}: Boolean;\\s+begin\\s+Result := False;\\s+end;`));
    if (!m) add("W11", ISS, `${fn} must exist and return False`);
  }
  const probe = body.match(/function AppFileInUse[\s\S]*?\nend;/)?.[0] ?? "";
  if (
    !probe.includes("Path := ExpandConstant('{app}\\' + Name);") ||
    !/if not FileExists\(Path\) then\s+exit;/.test(probe) ||
    !probe.includes("Handle := CreateFileW(Path, $40000000, 0, 0, 3, 0, 0);") ||
    !/if Handle = -1 then\s+Result := True\s+else\s+CloseHandle\(Handle\);/.test(probe) ||
    /DeleteFile|RenameFile|SaveStringToFile|FileCopy|DelTree|MoveFile/i.test(probe)
  ) {
    add("W11", ISS, "AppFileInUse must open the existing file inside {app} with write access and no sharing, fail closed, close the handle, and change nothing");
  }
  const prepare = body.match(/function PrepareToInstall[\s\S]*?\nend;/)?.[0] ?? "";
  if (
    !/NeedsRestart := False;/.test(prepare) ||
    !prepare.includes("if AppFileInUse('0xenz0-dev-shell.exe') then") ||
    !prepare.includes("else if AppFileInUse('gentle-shell-server.exe') then") ||
    !/Result := '[^']*nothing was changed/.test(prepare)
  ) {
    add("W11", ISS, "PrepareToInstall must return an error (restart not requested) when the app or server exe in {app} is in use");
  }
  const init = body.match(/function InitializeUninstall: Boolean;[\s\S]*?\nend;/)?.[0] ?? "";
  if (
    !/Result := True;/.test(init) ||
    !init.includes("if AppFileInUse('0xenz0-dev-shell.exe') or AppFileInUse('gentle-shell-server.exe') then") ||
    !/begin[\s\S]*SuppressibleMsgBox\([\s\S]*Result := False;\s+end;\s*end;/.test(init) ||
    /(^|[^A-Za-z])MsgBox\(/.test(init)
  ) {
    add("W11", ISS, "InitializeUninstall must return False when the app or server exe in {app} is in use");
  }

  // W12
  const prev = body.match(/function PreviousInstallFound: Boolean;[\s\S]*?\nend;/)?.[0] ?? "";
  const keyGuid = prev.match(/CurrentVersion\\Uninstall\\\{([0-9A-F-]+)\}_is1/i)?.[1];
  if (
    !appId || keyGuid?.toUpperCase() !== appId.toUpperCase() ||
    !/RegKeyExists\(HKCU, /.test(prev) ||
    !prev.includes("FileExists(ExpandConstant('{app}\\0xenz0-dev-shell.exe'))") ||
    !prev.includes("FileExists(ExpandConstant('{app}\\gentle-shell-server.exe'))")
  ) {
    add("W12", ISS, "previous install detection (PreviousInstallFound) must use this installer's own AppId uninstall key and the exes in {app}");
  }
  const before = (text, a, b) => text.indexOf(a) >= 0 && text.indexOf(b) > text.indexOf(a);
  const msgLine = "Result := '[^']*";
  const noExit = (cond) => new RegExp(cond + "\\s+begin\\s+" + msgLine + "nothing was changed\\.';\\s+exit;\\s+end;");
  const sessionOk =
    sessions &&
    before(sessions, "if not FileExists(ServerExePath) then", "GetEnv('GENTLE_SHELL_GPUI_DATA_DIR') <> ''") &&
    before(sessions, "GetEnv('GENTLE_SHELL_GPUI_DATA_DIR') <> ''", "Pos('%', ServerExePath + StateFolder + SessionsOutFile) > 0") &&
    before(sessions, "Pos('%', ServerExePath + StateFolder + SessionsOutFile) > 0", "RunServerCommand('status', Listed)") &&
    before(sessions, "RunServerCommand('status', Listed)", "RunServerCommand('list --json', Listed)") &&
    /if not FileExists\(ServerExePath\) then\s+exit;/.test(sessions) &&
    new RegExp("GetEnv\\('GENTLE_SHELL_GPUI_DATA_DIR'\\) <> '' then\\s+begin\\s+" + msgLine + "could not check whether 0xenz0-dev has open sessions: GENTLE_SHELL_GPUI_DATA_DIR is set[^']*Unset it, or close 0xenz0-dev with all its tabs[^']*nothing was changed\\.';\\s+exit;\\s+end;").test(sessions) &&
    new RegExp("if Pos\\('%', ServerExePath \\+ StateFolder \\+ SessionsOutFile\\) > 0 then\\s+begin\\s+" + msgLine + "percent sign[^']*nothing was changed\\.';\\s+exit;\\s+end;").test(sessions) &&
    noExit("if not RunServerCommand\\('status', Listed\\) then").test(sessions) &&
    /if Copy\(Listed, 1, 11\) = 'not running' then\s+exit;\s+if Copy\(Listed, 1, 18\) <> 'running; endpoint ' then\s+begin\s+Result := '[^']*nothing was changed\.';\s+exit;\s+end;/.test(sessions) &&
    noExit("if not RunServerCommand\\('list --json', Listed\\) then").test(sessions) &&
    /if Listed = '\[\]' then\s+exit;\s+if \(Length\(Listed\) > 1\) and \(Listed\[1\] = '\['\) then\s+Result := '[^']*open sessions[^']*nothing was changed\.'\s+else\s+Result := '[^']*nothing was changed\.';\s*end;$/.test(sessions) &&
    // the server paths and the command line, in the helpers
    body.includes("Result := ExpandConstant('{userappdata}\\0xenz0-dev-shell\\server');") &&
    body.includes("Result := ExpandConstant('{tmp}\\0xenz0-dev-sessions.txt');") &&
    body.includes("Result := ExpandConstant('{app}\\gentle-shell-server.exe');") &&
    params.includes("'/D /V:OFF /S /C \"set \"GENTLE_SHELL_SERVER_DIR=' + StateFolder + '\" && \"' + ServerExePath +") &&
    /if Exec\(ExpandConstant\('\{cmd\}'\), Params, '', SW_HIDE, ewWaitUntilTerminated, Code\) and \(Code = 0\) and\s+LoadStringFromFile\(SessionsOutFile, Raw\) then\s+begin\s+Listed := Trim\(String\(Raw\)\);\s+Result := True;\s+end;\s*end;$/.test(runner) &&
    /Result := False;\s+Listed := '';/.test(runner) &&
    !/\bstop\b/i.test(sessions.replace(/'[^']*'/g, ""));
  if (!sessionOk) {
    add("W12", ISS, "session check (ActiveSessionsMessage) must be read-only and fail closed: GENTLE_SHELL_GPUI_DATA_DIR refusal, fork state folder, cmd.exe set + status into {tmp} (no % in paths), success only on exit 0 and 'not running' or 0 sessions");
  }
  const prep = body.match(/function PrepareToInstall[\s\S]*?\nend;/)?.[0] ?? "";
  if (
    !/else if PreviousInstallFound then\s+begin\s+Result := ActiveSessionsMessage;\s+if Result = '' then\s+Result := BackupCurrentPair;\s+end;\s*end;$/.test(prep) ||
    !before(prep, "AppFileInUse('gentle-shell-server.exe')", "PreviousInstallFound")
  ) {
    add("W12", ISS, "PrepareToInstall must run the in-use probe, then the session check, then BackupCurrentPair, only for a previous install");
  }
  const backup = body.match(/function BackupCurrentPair: String;[\s\S]*?\nend;/)?.[0] ?? "";
  const delTrees = [...backup.matchAll(/DelTree\(([^,]*),/g)].map((m) => m[1]);
  // every DelTree(Old, ...) is guarded by DirExists(Dir): previous.old is never deleted while previous is absent
  const oldGuarded = [...backup.matchAll(/DelTree\(Old,/g)].every((m) => /if (DirExists\(Old\) and )?DirExists\(Dir\) then\s+$/.test(backup.slice(0, m.index)));
  if (
    !backup.includes("Dir := ExpandConstant('{app}\\previous');") ||
    !backup.includes("Stage := ExpandConstant('{app}\\previous.new');") ||
    !backup.includes("Old := ExpandConstant('{app}\\previous.old');") ||
    // an orphan previous.old is renamed back to previous before anything else happens
    !/PreviousBackedUp := False;\s+Dir := [^\n]*\n\s+Stage := [^\n]*\n\s+Old := [^\n]*\n\s+if DirExists\(Old\) and not DirExists\(Dir\) then\s+begin\s+if not RenameFile\(Old, Dir\) then\s+begin\s+Result := '[^']*from the previous\.old folder inside the install folder; nothing was changed\.';\s+exit;\s+end;\s+end;\s+if not \(FileExists/.test(backup) ||
    !/if not \(FileExists\(ExpandConstant\('\{app\}\\0xenz0-dev-shell\.exe'\)\) and FileExists\(ExpandConstant\('\{app\}\\gentle-shell-server\.exe'\)\)\) then\s+exit;/.test(backup) ||
    (backup.match(/FileCopy\(/g) ?? []).length !== 2 ||
    !/PrevAppSha := FileSha\(ExpandConstant\('\{app\}\\0xenz0-dev-shell\.exe'\)\);\s+PrevSrvSha := FileSha\(ExpandConstant\('\{app\}\\gentle-shell-server\.exe'\)\);\s+DelTree\(Stage, True, True, True\);\s+if DirExists\(Old\) and DirExists\(Dir\) then\s+DelTree\(Old, True, True, True\);\s+if \(PrevAppSha = ''\) or \(PrevSrvSha = ''\) or not ForceDirectories\(Stage\) or\s+not FileCopy\(ExpandConstant\('\{app\}\\0xenz0-dev-shell\.exe'\), Stage \+ '\\0xenz0-dev-shell\.exe', False\) or\s+not FileCopy\(ExpandConstant\('\{app\}\\gentle-shell-server\.exe'\), Stage \+ '\\gentle-shell-server\.exe', False\) or\s+\(CompareText\(FileSha\(Stage \+ '\\0xenz0-dev-shell\.exe'\), PrevAppSha\) <> 0\) or\s+\(CompareText\(FileSha\(Stage \+ '\\gentle-shell-server\.exe'\), PrevSrvSha\) <> 0\) then\s+begin\s+Result := '[^']*intact\.';\s+exit;\s+end;/.test(backup) ||
    !/if DirExists\(Dir\) and not RenameFile\(Dir, Old\) then\s+begin\s+Result := '[^']*intact\.';\s+exit;\s+end;/.test(backup) ||
    !/if not RenameFile\(Stage, Dir\) then\s+begin\s+if DirExists\(Old\) and not RenameFile\(Old, Dir\) then\s+Result := '[^']*previous\.old[^']*'\s+else\s+Result := '[^']*intact\.';\s+exit;\s+end;\s+if DirExists\(Dir\) then\s+DelTree\(Old, True, True, True\);\s+PreviousBackedUp := True;\s*end;$/.test(backup) ||
    (backup.match(/RenameFile\(/g) ?? []).length !== 4 ||
    delTrees.length !== 3 || delTrees.some((d) => d !== "Stage" && d !== "Old") || !oldGuarded ||
    /DeleteFile|userappdata|localappdata|appdata|\.json|\.db|\.sqlite|auth/i.test(backup) ||
    // the only other FileCopy in the script is the restore (post-install); none may read user data
    /FileCopy\([^)]*\{(userappdata|localappdata)/i.test(body)
  ) {
    add("W12", ISS, "backup (BackupCurrentPair) must put an orphan previous.old back first, stage and hash only the exe pair in {app}\\previous.new, swap it in with every step checked (older backup kept or put back on failure), delete previous.old only while previous exists, and write nothing user-data related");
  }
  // Deleting or renaming files belongs to the backup helper alone; nothing else in [Code] may, and nothing may end processes.
  const codeOnly = body.slice(body.indexOf("[Code]"));
  const outsideBackup = codeOnly.replace(backup, "");
  if (/\b(DelTree|DeleteFile|DeleteFileNow|DelayDeleteFile|RemoveDir|RenameFile|RemoveDirectory|MoveFile)\w*\(/i.test(outsideBackup.replace(/function AppFileInUse[\s\S]*?\nend;/, "")) || /DeleteFile|RemoveDir|RenameFile/i.test(probe)) {
    add("W12", ISS, "[Code] may delete or rename files only inside BackupCurrentPair (its own previous.new / previous.old folders and the swap); no DelTree/DeleteFile/RenameFile elsewhere");
  }
  for (const m of body.matchAll(/external\s+'([^'@]+)@([^']*)'/gi)) {
    if (!/^(CreateFileW|CloseHandle)$/.test(m[1]) || !/^kernel32\.dll\b/i.test(m[2])) {
      add("W12", ISS, "external import " + m[1] + "@" + m[2] + " is not allowed (only CreateFileW and CloseHandle from kernel32.dll, for the in-use probe; never process APIs)");
    }
  }
  const post = body.match(/procedure CurStepChanged[\s\S]*?\nend;/)?.[0] ?? "";
  const exitCode = body.match(/function GetCustomSetupExitCode: Integer;[\s\S]*?\nend;/)?.[0] ?? "";
  const pair = body.match(/function PairInstalled: Boolean;[\s\S]*?\nend;/)?.[0] ?? "";
  const restoredMatch = body.match(/function RestoredPairMatches: Boolean;[\s\S]*?\nend;/)?.[0] ?? "";
  if (
    !/if CurStep <> ssPostInstall then\s+exit;\s+if PairInstalled then\s+exit;\s+InstallVerifyFailed := True;/.test(post) ||
    !/Restored := PreviousBackedUp and\s+FileCopy\(ExpandConstant\('\{app\}\\previous\\0xenz0-dev-shell\.exe'\), ExpandConstant\('\{app\}\\0xenz0-dev-shell\.exe'\), False\) and\s+FileCopy\(ExpandConstant\('\{app\}\\previous\\gentle-shell-server\.exe'\), ExpandConstant\('\{app\}\\gentle-shell-server\.exe'\), False\) and\s+RestoredPairMatches;/.test(post) ||
    !/if Restored then\s+SuppressibleMsgBox\('[^']*was restored from the previous folder[^']*', mbError, MB_OK, IDOK\)\s+else if PreviousBackedUp then\s+SuppressibleMsgBox\('[^']*could not be restored automatically[^']*', mbError, MB_OK, IDOK\)\s+else\s+SuppressibleMsgBox\('[^']*no earlier version had been saved to restore[^']*', mbError, MB_OK, IDOK\);\s*end;$/.test(post) ||
    (post.match(/SuppressibleMsgBox\(/g) ?? []).length !== 3 || /(^|[^A-Za-z])MsgBox\(/.test(post) ||
    !/if InstallVerifyFailed then\s+Result := 1\s+else\s+Result := 0;/.test(exitCode) ||
    !/Result := \(PrevAppSha <> ''\) and \(PrevSrvSha <> ''\) and\s+\(CompareText\(FileSha\(ExpandConstant\('\{app\}\\0xenz0-dev-shell\.exe'\)\), PrevAppSha\) = 0\) and\s+\(CompareText\(FileSha\(ExpandConstant\('\{app\}\\gentle-shell-server\.exe'\)\), PrevSrvSha\) = 0\);/.test(restoredMatch) ||
    !/Result := False;\s+if not \(FileExists\(ExpandConstant\('\{app\}\\0xenz0-dev-shell\.exe'\)\) and FileExists\(ExpandConstant\('\{app\}\\gentle-shell-server\.exe'\)\)\) then\s+exit;\s+try\s+Result := \(CompareText\(GetSHA256OfFile\(ExpandConstant\('\{app\}\\0xenz0-dev-shell\.exe'\)\), '\{#GetSHA256OfFile\(SourceExe\)\}'\) = 0\) and\s+\(CompareText\(GetSHA256OfFile\(ExpandConstant\('\{app\}\\gentle-shell-server\.exe'\)\), '\{#GetSHA256OfFile\(ServerExe\)\}'\) = 0\);\s+except\s+Result := False;\s+end;\s*end;$/.test(pair)
  ) {
    add("W12", ISS, "post-install check (CurStepChanged ssPostInstall) must verify that the installed app and server exes match the SHA-256 of the built SourceExe/ServerExe (fail closed), restore and re-hash the pair saved by this run from {app}\\previous (never claiming a restore without one), and fail Setup (GetCustomSetupExitCode)");
  }
  // The post-install launch must not run after a failed verification.
  const verified = body.match(/function InstallVerified: Boolean;[\s\S]*?\nend;/)?.[0] ?? "";
  if (
    !/^Filename: "\{app\}\\0xenz0-dev-shell\.exe"; Description: [^\n]*Flags: nowait postinstall skipifsilent; Check: InstallVerified$/m.test(body) ||
    !/begin\s+Result := not InstallVerifyFailed;\s+end;$/.test(verified)
  ) {
    add("W12", ISS, "the [Run] launch of 0xenz0-dev-shell.exe must have Check: InstallVerified (false after a failed pair verification) so a failed update never starts the app");
  }
  // W15: Inno calls UpdateReadyMemo with these documented parameter names, and a Pascal keyword such as `Type` there is
  // rejected by ISCC ("Identifier expected", seen on a hosted runner), which no text check of the other rules could see.
  if (!/function UpdateReadyMemo\(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String\): String;/.test(body)) {
    add("W15", ISS, "UpdateReadyMemo must use Inno's documented parameter names (no Pascal keyword such as Type as a parameter)");
  }
  const memo = body.match(/function UpdateReadyMemo[\s\S]*?\nend;/)?.[0] ?? "";
  const messages = iss.match(/^\[Messages\]\r?\n((?:(?!\[).*\r?\n?)*)/m)?.[1] ?? "";
  const recoveryText = /^(FinishedLabel|FinishedLabelNoIcons)=.*If this version does not work: close 0xenz0-dev, copy 0xenz0-dev-shell\.exe and gentle-shell-server\.exe \(both together\) from the previous folder inside the install folder back over the files next to it, or run the previous installer again\./gm;
  if (
    (messages.match(recoveryText) ?? []).length !== 2 ||
    !/To go back, close 0xenz0-dev and copy that pair \(both together\) over the files next to it, or run the previous installer again\./.test(memo) ||
    !memo.includes("previous folder inside the install folder")
  ) {
    add("W12", ISS, "the recovery step (copy the pair from {app}\\previous back, or reinstall the previous installer) must be in UpdateReadyMemo and in FinishedLabel/FinishedLabelNoIcons");
  }
  checkWorkflow(root, add);
  checkNotice(root, iss, add);
  return problems;
}

const atLeast = (version, major, minor) => {
  const [a = 0, b = 0] = version.split(".").map(Number);
  return a > major || (a === major && b >= minor);
};

/** W13: the Windows installer workflow, read as text. */
function checkWorkflow(root, add) {
  const path = join(root, WORKFLOW);
  if (!existsSync(path)) return add("W13", WORKFLOW, "file missing, cannot confirm the workflow is safe");
  const raw = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  const text = raw.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  const w = (message) => add("W13", WORKFLOW, message);

  if (/pull_request_target/.test(text)) w("pull_request_target is forbidden (it runs with secrets on untrusted code)");
  if (/\bgh\s+(release|api)\b|\bgit\s+(tag|push)\b|softprops|create-release|action-gh-release/i.test(text)) {
    w("release, tag or push tooling (gh release, git tag, git push, softprops): this workflow never publishes");
  }
  if (/\bsecrets\./.test(text) || /\bsecrets:\s*inherit/.test(text)) w("secrets are not allowed in this workflow (no signing, no publishing)");
  if (/\b(choco|chocolatey|winget|scoop)\b/i.test(text)) w("no package manager installs: Inno Setup comes only from the pinned, hash-verified download");

  // One top-level `permissions:` with exactly `contents: read`; any other permissions line fails.
  const perms = [...text.matchAll(/^([ \t]*)permissions:(.*)$/gm)];
  const top = text.match(/^permissions:[ \t]*\n((?:[ \t]+\S.*\n?)*)/m);
  const entries = top ? top[1].split("\n").map((l) => l.trim()).filter(Boolean) : [];
  if (perms.length !== 1 || !top || perms[0][1] !== "" || perms[0][2].trim() !== "" || entries.length !== 1 || entries[0] !== "contents: read") {
    w("permissions must be exactly one top-level block with `contents: read` and nothing else (no job-level permissions)");
  }

  for (const [, ref] of text.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)) {
    if (!/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(ref)) w(`action ${ref} is not pinned to a full 40-character commit SHA`);
  }

  const on = text.match(/^on:\n((?:[ \t]+.*\n|\n)*)/m)?.[1] ?? "";
  const prBlock = on.match(/^  pull_request:\n((?:    .*\n)*)/m)?.[1] ?? "";
  for (const p of ["packaging/windows/**", "scripts/check-windows-installer*", ".github/workflows/windows-installer.yml"]) {
    if (!prBlock.includes(`- "${p}"`)) w(`the pull_request paths filter must list "${p}"`);
  }
  if (!/^  workflow_dispatch:/m.test(on)) w("workflow_dispatch trigger is required");
  if (!/version:[\s\S]*?default: 0\.0\.0-ci/.test(on) || !/build_product:[\s\S]*?default: false/.test(on)) {
    w("workflow_dispatch inputs must be version (default 0.0.0-ci) and build_product (boolean, default false)");
  }
  if (!/^concurrency:\n[ \t]+group:.*\n(?:[ \t]+.*\n)*?[ \t]+cancel-in-progress: true$/m.test(text)) {
    w("concurrency with a group and cancel-in-progress: true is required");
  }

  const jobsText = text.match(/^jobs:\n([\s\S]*)$/m)?.[1] ?? "";
  const jobs = {};
  let current = null;
  for (const line of jobsText.split("\n")) {
    const head = line.match(/^  ([\w-]+):\s*$/);
    if (head) jobs[(current = head[1])] = "";
    else if (current) jobs[current] += line + "\n";
  }
  for (const [name, body] of Object.entries(jobs)) {
    if (!/^    timeout-minutes:\s*\d+\s*$/m.test(body)) w(`job ${name} has no timeout-minutes`);
    if (!/^    runs-on:\s*windows-latest\s*$/m.test(body)) w(`job ${name} must run on windows-latest`);
    if (/upload-artifact/.test(body) && name !== "build-product") w(`job ${name} uploads an artifact: only build-product may upload`);
  }
  if (!jobs["installer-qa"]) w("job installer-qa is missing");
  const product = jobs["build-product"];
  if (product === undefined) w("job build-product is missing");
  else {
    if (!/^    if: github\.event_name == 'workflow_dispatch' && inputs\.build_product\s*$/m.test(product)) {
      w("build-product must run only for workflow_dispatch with inputs.build_product");
    }
    if (!/^    needs: installer-qa\s*$/m.test(product)) w("build-product must need installer-qa");
    if (!/upload-artifact/.test(product)) w("build-product must upload the installer artifact");
    if (!/retention-days:\s*14\s*$/m.test(product)) w("artifact retention-days must be 14");
    for (const d of ["AppVersion", "SourceExe", "ServerExe", "OutputDir", "IconFile"]) {
      if (!product.includes(`/D${d}=`)) w(`build-product must pass /D${d}= to ISCC`);
    }
    if (!/--locked/.test(product) || !/--profile dist/.test(product)) w("build-product must build with --locked --profile dist");
    if (!/0xenz0-dev-v\$\(\$env:PRODUCT_VERSION\)-windows-x64-setup\.exe/.test(product)) {
      w("the installer name must be 0xenz0-dev-v<version>-windows-x64-setup.exe, as installer.iss writes it");
    }
  }

  // Inno Setup: pinned version and SHA-256, minimum 6.4, verified before anything runs.
  const version = text.match(/^\s*INNO_VERSION:\s*"(\d+(?:\.\d+)+)"/m)?.[1];
  if (!version || !atLeast(version, 6, 4)) w("INNO_VERSION must be pinned to Inno Setup 6.4 or newer");
  if (!/^\s*INNO_SHA256:\s*"[0-9a-f]{64}"\s*$/m.test(text)) w("INNO_SHA256 must be a pinned SHA-256 (64 lowercase hex digits)");
  const mins = [...text.matchAll(/-MinVersion\s+(\d+\.\d+(?:\.\d+)*)/g)].map((m) => m[1]);
  if (!mins.length || mins.some((m) => !atLeast(m, 6, 4))) w("every ensure-inno-setup.ps1 call must pass -MinVersion 6.4.0 or newer");
  const ensurePath = join(root, ENSURE_INNO);
  const ensure = existsSync(ensurePath) ? readFileSync(ensurePath, "utf8").replace(/\r\n/g, "\n") : "";
  const verify = ensure.search(/if \(\$actual -ne \$Sha256\) \{\n\s*Remove-Item[^\n]*\n\s*throw /);
  const launch = ensure.search(/Start-Process -FilePath \$setup/);
  if (verify < 0 || launch < 0 || verify > launch || !/Get-FileHash -LiteralPath \$setup -Algorithm SHA256/.test(ensure) || !/\$Sha256 -notmatch '\^\[0-9a-f\]\{64\}\$'/.test(ensure)) {
    w(`${ENSURE_INNO} must hash the download and fail closed (throw) on a SHA-256 mismatch before running it`);
  }
}

/** W14: NOTICE.txt is shipped and keeps the attribution; nothing is claimed for the maintainer. */
function checkNotice(root, iss, add) {
  const n = (message) => add("W14", NOTICE, message);
  if (!/^Source: "NOTICE\.txt"; DestDir: "\{app\}"; Flags: ignoreversion$/m.test(iss)) {
    add("W14", ISS, "NOTICE.txt is not installed to {app}\\NOTICE.txt");
  }
  const path = join(root, NOTICE);
  if (!existsSync(path)) return n("file missing");
  const raw = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  const flat = raw.replace(/\n\s*>\s?/g, " ").replace(/\s+/g, " ");
  const quote =
    "**Trademark notice:** The gentle-shell\u2122 and gentle-pi\u2122 names and associated logos are trademarks of Alan Buscaglia. The MIT License applies to the code; it does not permit implying endorsement or official affiliation. See Gentle Shell's [TRADEMARKS.md](https://github.com/Gentleman-Programming/gentle-shell/blob/main/TRADEMARKS.md).";
  if (!flat.includes(quote)) n("the upstream trademark notice naming Alan Buscaglia must be quoted verbatim");
  if (!raw.includes("70704573dabcf1d91cc6f12bdc9d2c7db8cbef25")) n("the upstream commit 70704573dabcf1d91cc6f12bdc9d2c7db8cbef25 is not cited");
  if (!/personal, privately distributed adaptation/.test(flat) || !/Gentleman Programming/.test(raw)) {
    n("must say this is a personal, privately distributed adaptation based on Gentle Shell GPUI by Gentleman Programming");
  }
  if (!/no root LICENSE file and no copyright line/.test(flat)) n("must state that upstream has no root LICENSE text or copyright line and that none is claimed");
  const holders = ["Copyright (c) 2023 LobeHub", "Copyright (c) 2026 0toshigami", "Copyright (c) 2020 Riey"];
  for (const h of holders) if (!raw.includes(h)) n(`must name the bundled MIT holder ${h.replace("Copyright (c) ", "")} (${h})`);
  if (!/option-ext is licensed MPL-2\.0/.test(flat) || !/unmodified/.test(flat)) n("must say option-ext is MPL-2.0 and used unmodified");
  if (!/dependency-licenses\.txt/.test(raw)) n("must refer to the dependency-licenses.txt produced by the build");
  if (!/CREDITS\.md/.test(raw)) n("must mention CREDITS.md for contributors");
  // No copyright line for anyone but the three named holders (never the maintainer).
  const seen = [...raw.matchAll(/Copyright \([cC]\) (\d{4}) ([^\n.]+)/g)].map((m) => `Copyright (c) ${m[1]} ${m[2].trim()}`);
  const stray = seen.filter((l) => !holders.includes(l));
  if (stray.length || /copyright[^\n]*(lorenzo|dalma)/i.test(raw)) {
    n(`unexpected copyright line (only the three bundled holders may appear, never the maintainer): ${stray.join("; ")}`);
  }
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const problems = check(resolve(process.argv[2] ?? "."));
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    console.error(`\n${problems.length} Windows installer problem(s). This checks the script's text only; it does not build or install.`);
    process.exit(1);
  }
  console.log("windows-installer: ok (W1-W15, text only)");
}
