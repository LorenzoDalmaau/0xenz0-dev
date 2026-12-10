// Tests for scripts/check-windows-installer.mjs. Run with `node --test scripts/check-windows-installer.test.mjs`.
// Each test copies the real installer files into a temp directory, breaks one thing, and runs the script.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SCRIPT = join(HERE, "check-windows-installer.mjs");
const ISS = "packaging/windows/installer.iss";
const GSD = "packaging/windows/gsd.cmd";
const NOTICE = "packaging/windows/NOTICE.txt";
const WF = ".github/workflows/windows-installer.yml";
const ENSURE = "packaging/windows/tests/ensure-inno-setup.ps1";
const made = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

// Line endings follow git's settings; the checks and mutations below work on LF.
const real = (path) => readFileSync(join(REPO, path), "utf8").replace(/\r\n/g, "\n");

/** The real installer files with `edit(path, text)` applied to each; `null` removes the file. */
function project(edit = (_path, text) => text) {
  const root = mkdtempSync(join(tmpdir(), "check-windows-installer-"));
  made.push(root);
  for (const path of [ISS, GSD, NOTICE, WF, ENSURE]) {
    const text = edit(path, real(path));
    if (text === null) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

/** Replaces `from` with `to` in one file; fails the test if `from` is not there (the mutation would be a no-op). */
function mutate(file, from, to) {
  return project((path, text) => {
    if (path !== file) return text;
    assert.ok(text.includes(from), `the real ${file} no longer contains ${JSON.stringify(from)}`);
    return text.replace(from, to);
  });
}

function run(root) {
  const out = spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });
  return { code: out.status, out: out.stdout, err: out.stderr };
}

function fails(root, pattern) {
  const { code, err } = run(root);
  assert.equal(code, 1, err);
  assert.match(err, pattern);
}

test("the real installer files pass", () => {
  const { code, out, err } = run(REPO);
  assert.equal(code, 0, err);
  assert.equal(out, "windows-installer: ok (W1-W15, text only)\n");
  assert.equal(err, "");
});

test("W1: upstream's AppId fails, a malformed one fails", () => {
  const id = /AppId=\{\{[^}\r\n]*\}/;
  const upstream = "AppId={{EA8317C7-3FC6-4F38-B4D6-C32357A71260}";
  fails(project((p, t) => (p === ISS ? t.replace(id, upstream) : t)), /W1 .*AppId is upstream's/);
  fails(project((p, t) => (p === ISS ? t.replace(id, "AppId={{not-a-guid}") : t)), /W1 .*not a GUID/);
});

test("W1: a missing installer fails instead of passing unseen", () => {
  fails(project((p, t) => (p === ISS ? null : t)), /W1 .*file missing/);
});

test("W2: upstream's product name or repository outside a comment fails; comments may keep them", () => {
  fails(mutate(ISS, 'AppName=0xenz0-dev', "AppName=Gentle Shell"), /W2 .*upstream product name outside a comment/);
  fails(mutate(ISS, "DefaultDirName={localappdata}\\Programs\\0xenz0-dev", "DefaultDirName={localappdata}\\Programs\\Gentle Shell"), /W2 .*DefaultDirName/);
  fails(
    mutate(ISS, "AppSupportURL=", "AppSupportURL=https://github.com/Gentleman-Programming/gentle-shell-gpui/issues#"),
    /W2 .*upstream's repository outside a comment/,
  );
});

test("W3: upstream's executable name fails in the installer and in gsd.cmd", () => {
  fails(mutate(ISS, "UninstallDisplayIcon={app}\\0xenz0-dev-shell.exe", "UninstallDisplayIcon={app}\\gentle-shell-gpui.exe"), /W3 .*upstream's executable name/);
  fails(mutate(GSD, "0xenz0-dev-shell.exe", "gentle-shell-gpui.exe"), /W3 packaging\/windows\/gsd\.cmd:\d+: upstream's executable name/);
});

test("W3: gsd.cmd keeps the marker the app uses to recognise its shim, and runs the product exe", () => {
  const gsd = real(GSD);
  assert.match(gsd, /^rem gentle-shell-gpui gsd shim/m);
  assert.match(gsd, /"%~dp0\.\.\\0xenz0-dev-shell\.exe" --tab %\*/);
});

test("W3: a deleted gsd.cmd fails", () => {
  fails(project((p, t) => (p === GSD ? null : t)), /W3 .*gsd\.cmd: file missing/);
});

test("W4: the server stays installed, installed from {#ServerExe}, never stopped by Setup", () => {
  const iss = real(ISS);
  assert.match(iss, /Source: "\{#ServerExe\}"; DestDir: "\{app\}"; Flags: ignoreversion\n/);
  // Since the upgrade design (W12) there is exactly one Exec: the two read-only server commands; see the W4 test below.
  assert.doesNotMatch(iss, /StopServer|SetEnvironmentVariable|taskkill/);
  assert.equal(run(REPO).code, 0);
});

test("W4: losing the server, or Setup stopping/killing/running anything, fails", () => {
  fails(mutate(ISS, 'Source: "{#ServerExe}"; DestDir: "{app}"; Flags: ignoreversion', 'Source: "{#ServerExe}"; DestDir: "{app}"; Flags: ignoreversion; BeforeInstall: StopServer'), /W4 .*Setup must not stop/);
  fails(mutate(ISS, "[Code]\n", "[Code]\nprocedure Evil;\nvar C: Integer;\nbegin\n  Exec('taskkill', '/im gentle-shell-server.exe', '', SW_HIDE, ewWaitUntilTerminated, C);\nend;\n"), /W4 .*Setup must not stop/);
  fails(mutate(ISS, "[Code]\n", "[Code]\nprocedure Evil;\nbegin\n  SetEnvironmentVariable('GENTLE_SHELL_SERVER_DIR', 'x');\nend;\n"), /W4 .*Setup must not stop/);
  fails(mutate(ISS, "[UninstallDelete]", '[UninstallRun]\nFilename: "{app}\\gentle-shell-server.exe"; Parameters: "stop"; RunOnceId: "x"\n\n[UninstallDelete]'), /W4 .*Setup must not stop/);
  fails(mutate(ISS, "[Run]\n", '[Run]\nFilename: "{app}\\gentle-shell-server.exe"; Parameters: "stop"\n'), /W4 .*Setup must not stop/);
  fails(mutate(ISS, 'Source: "{#ServerExe}"; DestDir: "{app}"; Flags: ignoreversion\n', ""), /W4 .*not installed from/);
});

test("W4: the user is told to close the server explicitly instead", () => {
  fails(mutate(ISS, "close 0xenz0-dev and its background server", "ignore"), /W4 .*UpdateReadyMemo/);
  fails(mutate(ISS, "function UpdateReadyMemo", "function Other"), /W4 .*UpdateReadyMemo/);
});

test("W11: Setup never closes applications nor restarts the machine", () => {
  fails(mutate(ISS, "CloseApplications=no", "CloseApplications=yes"), /W11 .*CloseApplications is not no/);
  fails(mutate(ISS, "CloseApplications=no", "CloseApplications=force"), /W11 .*CloseApplications is not no/);
  fails(mutate(ISS, "RestartApplications=no", "RestartApplications=yes"), /W11 .*RestartApplications is not no/);
  fails(mutate(ISS, "RestartIfNeededByRun=no", "RestartIfNeededByRun=yes"), /W11 .*RestartIfNeededByRun is not no/);
  fails(mutate(ISS, "Flags: ignoreversion\n; `gsd`", "Flags: ignoreversion restartreplace\n; `gsd`"), /W11 .*restart/);
});

test("W11: install and uninstall refuse, before any file change, when an exe in {app} is in use", () => {
  fails(mutate(ISS, "function PrepareToInstall", "function Other"), /W11 .*PrepareToInstall/);
  fails(mutate(ISS, "function InitializeUninstall", "function Other"), /W11 .*InitializeUninstall/);
  fails(mutate(ISS, "  else if AppFileInUse('gentle-shell-server.exe') then", "  else if False then"), /W11 .*PrepareToInstall/);
  fails(mutate(ISS, "  if AppFileInUse('0xenz0-dev-shell.exe') or AppFileInUse('gentle-shell-server.exe') then\n  begin", "  if False then\n  begin"), /W11 .*InitializeUninstall/);
  fails(mutate(ISS, "NeedsRestart := False;", "NeedsRestart := True;"), /W11 .*PrepareToInstall/);
  fails(mutate(ISS, "IDOK);\n    Result := False;\n  end;\nend;", "IDOK);\n    Result := True;\n  end;\nend;"), /W11 .*InitializeUninstall/);
});

test("W11: the in-use probe opens the exact file exclusively, never creates, truncates or deletes", () => {
  fails(mutate(ISS, "CreateFileW(Path, $40000000, 0, 0, 3, 0, 0)", "CreateFileW(Path, $40000000, 3, 0, 3, 0, 0)"), /W11 .*AppFileInUse/);
  fails(mutate(ISS, "CreateFileW(Path, $40000000, 0, 0, 3, 0, 0)", "CreateFileW(Path, $40000000, 0, 0, 2, 0, 0)"), /W11 .*AppFileInUse/);
  fails(mutate(ISS, "  if not FileExists(Path) then\n    exit;\n", ""), /W11 .*AppFileInUse/);
  fails(mutate(ISS, "    CloseHandle(Handle);\n", ""), /W11 .*AppFileInUse/);
  fails(mutate(ISS, "ExpandConstant('{app}\\' + Name)", "ExpandConstant('{localappdata}\\' + Name)"), /W11 .*AppFileInUse/);
});

test("W11: a silent uninstall never waits on a dialog: SuppressibleMsgBox, never MsgBox", () => {
  fails(mutate(ISS, "SuppressibleMsgBox('0xenz0-dev or its background", "MsgBox('0xenz0-dev or its background"), /W11 .*InitializeUninstall/);
  fails(mutate(ISS, "uninstaller again; nothing was changed.', mbError, MB_OK, IDOK);", "uninstaller again; nothing was changed.', mbError, MB_OK, IDOK);\n    MsgBox('x', mbError, MB_OK);"), /W11 .*InitializeUninstall/);
});

test("W11: UpdateReadyMemo no longer claims what Setup does not do", () => {
  fails(mutate(ISS, "Setup will not close or stop any process", "Setup closes what it needs"), /W4 .*UpdateReadyMemo/);
});

test("W5: elevation, Program Files, a machine hive or another architecture fails", () => {
  fails(mutate(ISS, "PrivilegesRequired=lowest", "PrivilegesRequired=admin"), /W5 .*PrivilegesRequired/);
  fails(mutate(ISS, "DefaultDirName={localappdata}\\Programs\\0xenz0-dev", "DefaultDirName={autopf}\\0xenz0-dev"), /W5 .*machine-wide location/);
  fails(mutate(ISS, "Root: HKCU;", "Root: HKLM;"), /W5 .*machine-wide location or hive/);
  fails(mutate(ISS, "ArchitecturesAllowed=x64compatible", "ArchitecturesAllowed=x64compatible x86"), /W5 .*ArchitecturesAllowed/);
});

test("W6: the version is an input: not required, hard-coded, or a wrong output name fails", () => {
  fails(mutate(ISS, "#error", "#pragma message"), /W6 .*not required/);
  fails(mutate(ISS, "AppVersion={#AppVersion}", "AppVersion=1.0.0"), /W6 .*AppVersion is not \{#AppVersion\}/);
  fails(mutate(ISS, "OutputBaseFilename=0xenz0-dev-v{#AppVersion}-windows-x64-setup", "OutputBaseFilename=0xenz0-dev-v{#AppVersion}-windows-x86_64-setup"), /W6 .*OutputBaseFilename/);
});

test("W7: deleting anything but {app}\\*.old (user data) fails", () => {
  fails(mutate(ISS, '[UninstallDelete]\n', '[UninstallDelete]\nType: filesandordirs; Name: "{userappdata}\\0xenz0-dev-shell"\n'), /W7 .*deletes more than/);
  fails(mutate(ISS, '[UninstallDelete]\n', '[UninstallDelete]\nType: filesandordirs; Name: "{app}"\n'), /W7 .*deletes more than/);
});

test("W7: the previous-exe cleanup stays (preserved behavior)", () => {
  const iss = real(ISS);
  assert.match(iss, /Type: files; Name: "\{app\}\\0xenz0-dev-shell\.exe\.old"/);
  assert.match(iss, /Type: files; Name: "\{app\}\\gentle-shell-server\.exe\.old"/);
});

test("W8: PATH handling stays: appended once for the user, removed on uninstall (preserved behavior)", () => {
  assert.equal(run(REPO).code, 0);
  fails(mutate(ISS, "Flags: preservestringtype; Check: NeedsAddPath", "Flags: preservestringtype; Check: Other"), /W8 .*NeedsAddPath/);
  fails(mutate(ISS, "RegWriteStringValue(HKCU", "RegWriteStringValue(HKLM"), /W8 .*uninstall does not remove/);
  fails(mutate(ISS, "ChangesEnvironment=yes", "ChangesEnvironment=no"), /W8 .*ChangesEnvironment/);
});

test("W8: uninstall removes only the first whole {app}\\bin entry and leaves later duplicates and the rest of PATH alone", () => {
  fails(mutate(ISS, "  if P > 0 then\n    Delete", "  while P > 0 do\n    Delete"), /W8 .*PATH removal/);
  fails(mutate(ISS, "Key := ';' + Uppercase(Entry) + ';';", "Key := Uppercase(Entry);"), /W8 .*PATH removal/);
  fails(mutate(ISS, "Delete(Result, P, Length(Entry) + 1);", "Delete(Result, P, Length(Result));"), /W8 .*PATH removal/);
  fails(mutate(ISS, "RemovePathEntry(Path, ExpandConstant('{app}\\bin'))", "RemovePathEntry(Path, '')"), /W8 .*PATH removal/);
});

test("W8: a PATH entry is removed only when this installation recorded adding it", () => {
  fails(mutate(ISS, "PathEntryAddedByInstaller\"; ValueData", "Other\"; ValueData"), /W8 .*marker/);
  fails(mutate(ISS, "Flags: uninsdeletevalue uninsdeletekeyifempty; Check: NeedsAddPath", "Check: NeedsAddPath"), /W8 .*marker/);
  fails(mutate(ISS, "Subkey: \"Software\\0xenz0-dev\"; ValueType: string; ValueName: \"PathEntryAddedByInstaller\"; ValueData: \"{app}\\bin\"; Flags: uninsdeletevalue uninsdeletekeyifempty; Check: NeedsAddPath(ExpandConstant('{app}\\bin'))", "Subkey: \"Software\\0xenz0-dev\"; ValueType: string; ValueName: \"PathEntryAddedByInstaller\"; ValueData: \"{app}\\bin\"; Flags: uninsdeletevalue uninsdeletekeyifempty"), /W8 .*marker/);
  fails(mutate(ISS, "  if not RegQueryStringValue(HKCU, 'Software\\0xenz0-dev', 'PathEntryAddedByInstaller', Added) then\n    exit;\n", "  Added := '';\n"), /W8 .*only after finding/);
  fails(mutate(ISS, "  if CompareText(Added, ExpandConstant('{app}\\bin')) <> 0 then\n    exit;\n", ""), /W8 .*only after finding/);
});

test("W8: PATH type, existence and value are preserved: preservestringtype, no {olddata}, no forced REG_EXPAND_SZ", () => {
  fails(mutate(ISS, "Flags: preservestringtype; Check: NeedsAddPath", "Check: NeedsAddPath"), /W8 .*PATH entry/);
  fails(mutate(ISS, 'ValueData: "{code:AppendedPath}"', 'ValueData: "{olddata};{app}\\bin"'), /W8 .*PATH entry|W8 .*olddata/);
  fails(mutate(ISS, "RegWriteStringValue(HKCU, 'Environment', 'Path', NewPath)", "RegWriteExpandStringValue(HKCU, 'Environment', 'Path', NewPath)"), /W8 .*never RegWriteExpandStringValue/);
  fails(mutate(ISS, "[Code]\n", "[Code]\nprocedure Evil;\nbegin\n  RegWriteExpandStringValue(HKCU, 'Environment', 'Path', 'x');\nend;\n"), /W8 .*never RegWriteExpandStringValue/);
  fails(mutate(ISS, "ValueName: \"PathValueCreatedByInstaller\"", "ValueName: \"Other\""), /W8 .*created/);
  fails(mutate(ISS, "Check: PathValueIsAbsent", "Check: NeedsAddPath(ExpandConstant('{app}\\bin'))"), /W8 .*created/);
});

test("W8: unreadable or unsupported PATH values fail closed; the value is deleted only when the installer created it and nothing else is left", () => {
  fails(mutate(ISS, "    if not RegQueryStringValue(HKCU, 'Environment', 'Path', Path) then\n      exit;\n", ""), /W8 .*fail closed/);
  fails(mutate(ISS, "  Result := False;\n  if RegValueExists(HKCU, 'Environment', 'Path') then", "  Result := True;\n  if RegValueExists(HKCU, 'Environment', 'Path') then"), /W8 .*fail closed/);
  fails(mutate(ISS, "if (NewPath = '') and (Created = '1') then", "if NewPath = '' then"), /W8 .*delete/);
  fails(mutate(ISS, "    RegDeleteValue(HKCU, 'Environment', 'Path')\n", "    RegDeleteValue(HKCU, 'Environment', 'Path');\n  RegDeleteValue(HKCU, 'Environment', 'Other')\n"), /W8 .*delete/);
  fails(mutate(ISS, "  if NewPath = Path then\n    exit;\n", ""), /W8 .*delete|W8 .*fail closed/);
});

test("W9: a developer's absolute path or a credential name fails", () => {
  fails(mutate(ISS, 'Source: "gsd.cmd"', 'Source: "C:\\dev\\gsd.cmd"'), /W9 .*absolute path/);
  fails(mutate(ISS, 'Source: "gsd.cmd"', 'Source: "..\\secrets\\token.txt"'), /W9 .*credential/);
  fails(mutate(GSD, '"%~dp0..\\0xenz0-dev-shell.exe" --tab', '"D:\\x\\0xenz0-dev-shell.exe" --tab'), /W9 packaging\/windows\/gsd\.cmd/);
});

test("W10: dropping the upstream attribution comment fails", () => {
  fails(project((p, t) => (p === ISS ? t.replace(/^;.*(Gentle Shell|Gentleman-Programming).*$/gm, "; x") : t)), /W10 .*attribution/);
});

// ---- W12: in-place upgrade, read-only session check, recovery copy (issue #31) ----

test("W4: the only program Setup starts is the existing server with `status` or `list --json`; stop/start or any other call fails", () => {
  const iss = real(ISS);
  assert.equal((iss.match(/\bExec\(/g) ?? []).length, 1); // one call site, in RunServerCommand
  assert.deepEqual([...iss.matchAll(/RunServerCommand\('([^']*)'/g)].map((m) => m[1]), ["status", "list --json"]);
  fails(mutate(ISS, "RunServerCommand('status', Listed)", "RunServerCommand('stop', Listed)"), /W4 .*Setup must not stop/);
  fails(mutate(ISS, "RunServerCommand('list --json', Listed)", "RunServerCommand('start', Listed)"), /W4 .*Setup must not stop/);
  fails(mutate(ISS, "RunServerCommand('list --json', Listed)", "RunServerCommand('list --json && stop', Listed)"), /W4 .*Setup must not stop/);
  fails(mutate(ISS, "  if Listed = '[]' then\n    exit;", "  RunServerCommand('status', Listed);\n  if Listed = '[]' then\n    exit;"), /W4 .*Setup must not stop/);
  fails(mutate(ISS, "[Code]\n", "[Code]\nprocedure Evil;\nvar C: Integer;\nbegin\n  Exec(ExpandConstant('{cmd}'), '/C x', '', SW_HIDE, ewWaitUntilTerminated, C);\nend;\n"), /W4 .*Setup must not stop/);
  fails(mutate(ISS, "[Code]\n", "[Code]\nprocedure Evil;\nbegin\n  SetEnvironmentVariable('GENTLE_SHELL_SERVER_DIR', 'x');\nend;\n"), /W4 .*Setup must not stop/);
  fails(mutate(ISS, "[Code]\n", "[Code]\nprocedure Evil;\nbegin\n  ShellExec('open', 'x', '', '', SW_HIDE, ewNoWait, Code);\nend;\n"), /W4 .*Setup must not stop/);
});

test("W4: ServerExe is required at build time like AppVersion", () => {
  assert.match(real(ISS), /^#ifndef ServerExe\n\s+#error ServerExe is required/m);
  fails(mutate(ISS, "#ifndef ServerExe\n  #error ServerExe is required (/DServerExe=...)\n#endif\n", ""), /W4 .*ServerExe is not required/);
  fails(mutate(ISS, "#error ServerExe", "#pragma message ServerExe"), /W4 .*ServerExe is not required/);
});

test("W12: a previous install is detected by this product's own uninstall key or its exes", () => {
  fails(mutate(ISS, "Uninstall\\{0CC41F5A-4A0F-426C-AACC-A19FD99CBED9}_is1", "Uninstall\\{EA8317C7-3FC6-4F38-B4D6-C32357A71260}_is1"), /W12 .*previous install/);
  fails(mutate(ISS, "    FileExists(ExpandConstant('{app}\\0xenz0-dev-shell.exe')) or\n", ""), /W12 .*previous install/);
  fails(mutate(ISS, "else if PreviousInstallFound then", "else if True then"), /W12 .*PrepareToInstall/);
});

test("W12: the two-step session check is read-only, uses the fork's own state folder and fails closed", () => {
  fails(mutate(ISS, "if GetEnv('GENTLE_SHELL_GPUI_DATA_DIR') <> '' then", "if False then"), /W12 .*session check/);
  fails(mutate(ISS, "Unset it, or close 0xenz0-dev with all its tabs", "Close all its tabs"), /W12 .*session check/);
  fails(mutate(ISS, "could not check whether 0xenz0-dev has open sessions: GENTLE_SHELL_GPUI_DATA_DIR", "could not do it: GENTLE_SHELL_GPUI_DATA_DIR"), /W12 .*session check/);
  fails(mutate(ISS, "if Pos('%', ServerExePath + StateFolder + SessionsOutFile) > 0 then", "if False then"), /W12 .*session check/);
  fails(mutate(ISS, "/D /V:OFF /S /C", "/D /S /C"), /W12 .*session check/);
  fails(mutate(ISS, "{userappdata}\\0xenz0-dev-shell\\server", "{localappdata}\\gentle-shell-server"), /W12 .*session check/);
  fails(mutate(ISS, "set \"GENTLE_SHELL_SERVER_DIR=", "set \"OTHER="), /W12 .*session check/);
  fails(mutate(ISS, "{tmp}\\0xenz0-dev-sessions.txt", "{app}\\0xenz0-dev-sessions.txt"), /W12 .*session check/);
  fails(mutate(ISS, "and (Code = 0) and\n", "and\n"), /W12 .*session check/);
  fails(mutate(ISS, "     LoadStringFromFile(SessionsOutFile, Raw) then", "     True then"), /W12 .*session check/);
  // step 1: status
  fails(mutate(ISS, "  if not RunServerCommand('status', Listed) then", "  if False then"), /W12 .*session check/);
  fails(mutate(ISS, "if Copy(Listed, 1, 11) = 'not running' then", "if Copy(Listed, 1, 3) = 'not' then"), /W12 .*session check/);
  fails(mutate(ISS, "if Copy(Listed, 1, 18) <> 'running; endpoint ' then", "if False then"), /W12 .*session check/);
  // step 2: list --json decides, and only an exact [] lets Setup go on
  fails(mutate(ISS, "  if not RunServerCommand('list --json', Listed) then", "  if False then"), /W12 .*session check/);
  fails(mutate(ISS, "  if Listed = '[]' then", "  if Listed = '' then"), /W12 .*session check/);
  fails(mutate(ISS, "  if (Length(Listed) > 1) and (Listed[1] = '[') then", "  if False then"), /W12 .*session check/);
});

test("W12: PrepareToInstall runs the in-use probe, then the session check, then the backup", () => {
  fails(mutate(ISS, "    Result := ActiveSessionsMessage;\n    if Result = '' then\n      Result := BackupCurrentPair;", "    Result := BackupCurrentPair;\n    if Result = '' then\n      Result := ActiveSessionsMessage;"), /W12 .*PrepareToInstall/);
  fails(mutate(ISS, "    Result := ActiveSessionsMessage;\n", "    Result := '';\n"), /W12 .*PrepareToInstall/);
  fails(mutate(ISS, "      Result := BackupCurrentPair;", "      Result := '';"), /W12 .*PrepareToInstall/);
});

test("W12: the backup stages and hashes the exe pair, swaps with every step checked, and never loses the last backup", () => {
  fails(mutate(ISS, "Dir := ExpandConstant('{app}\\previous');", "Dir := ExpandConstant('{userappdata}\\0xenz0-dev-shell\\previous');"), /W12 .*backup/);
  fails(mutate(ISS, "Stage + '\\gentle-shell-server.exe', False)", "Stage + '\\gentle-shell-server.exe', True)"), /W12 .*backup/);
  fails(mutate(ISS, "  if not RenameFile(Stage, Dir) then", "  if False then"), /W12 .*backup/);
  fails(mutate(ISS, "  if DirExists(Dir) and not RenameFile(Dir, Old) then", "  if DirExists(Dir) then"), /W12 .*backup/);
  fails(mutate(ISS, "    if DirExists(Old) and not RenameFile(Old, Dir) then", "    if False then"), /W12 .*backup/);
  fails(mutate(ISS, "  DelTree(Stage, True, True, True);\n", "  DelTree(Dir, True, True, True);\n"), /W12 .*backup/);
  fails(mutate(ISS, "(CompareText(FileSha(Stage + '\\gentle-shell-server.exe'), PrevSrvSha) <> 0) then", "False then"), /W12 .*backup/);
  fails(mutate(ISS, "[Code]\n", "[Code]\nprocedure Evil;\nbegin\n  FileCopy(ExpandConstant('{userappdata}\\0xenz0-dev-shell\\settings.json'), ExpandConstant('{app}\\previous\\settings.json'), False);\nend;\n"), /W12 .*backup/);
  // previous.old is deleted only while previous exists; an orphan previous.old is renamed back first
  fails(mutate(ISS, "  if DirExists(Dir) then\n    DelTree(Old, True, True, True);\n  PreviousBackedUp", "  DelTree(Old, True, True, True);\n  PreviousBackedUp"), /W12 .*backup/);
  fails(mutate(ISS, "  if DirExists(Old) and DirExists(Dir) then\n    DelTree(Old, True, True, True);\n", "  DelTree(Old, True, True, True);\n"), /W12 .*backup/);
  fails(mutate(ISS, "  if DirExists(Old) and not DirExists(Dir) then\n  begin\n    if not RenameFile(Old, Dir) then", "  if False then\n  begin\n    if not RenameFile(Old, Dir) then"), /W12 .*backup/);
  fails(mutate(ISS, "from the previous.old folder inside the install folder; nothing was changed.", "from somewhere; nothing was changed."), /W12 .*backup/);
});

test("W12: nothing else in [Code] deletes or renames files, and only the two kernel32 file imports exist", () => {
  fails(mutate(ISS, "[Code]\n", "[Code]\nprocedure Evil;\nbegin\n  DelTree(ExpandConstant('{app}'), True, True, True);\nend;\n"), /W12 .*delete or rename/);
  fails(mutate(ISS, "[Code]\n", "[Code]\nprocedure Evil;\nbegin\n  DeleteFile(ExpandConstant('{app}\\0xenz0-dev-shell.exe'));\nend;\n"), /W12 .*delete or rename/);
  fails(mutate(ISS, "[Code]\n", "[Code]\nprocedure Evil;\nbegin\n  RenameFile(ExpandConstant('{app}\\a'), ExpandConstant('{app}\\b'));\nend;\n"), /W12 .*delete or rename/);
  for (const [fn, sig] of [
    ["TerminateProcess", "function TerminateProcess(H: Longint; C: LongWord): Boolean;\n  external 'TerminateProcess@kernel32.dll stdcall';\n"],
    ["CreateProcessW", "function CreateProcessW(A: String): Boolean;\n  external 'CreateProcessW@kernel32.dll stdcall';\n"],
    ["OpenProcess", "function OpenProcess(A, B, C: LongWord): Longint;\n  external 'OpenProcess@kernel32.dll stdcall';\n"],
    ["DeleteFileW", "function DeleteFileW(A: String): Boolean;\n  external 'DeleteFileW@kernel32.dll stdcall';\n"],
  ]) {
    fails(mutate(ISS, "[Code]\n", "[Code]\n" + sig), new RegExp("W12 .*external import.*" + fn));
  }
});

test("W12: after the copy the installed pair must be the built pair (SHA-256); a mismatch restores and checks the saved pair, fails Setup, and skips the launch", () => {
  fails(mutate(ISS, "if CurStep <> ssPostInstall then", "if CurStep <> ssInstall then"), /W12 .*post-install/);
  fails(mutate(ISS, "FileCopy(ExpandConstant('{app}\\previous\\gentle-shell-server.exe'), ExpandConstant('{app}\\gentle-shell-server.exe'), False) and\n    RestoredPairMatches;", "FileCopy(ExpandConstant('{app}\\previous\\gentle-shell-server.exe'), ExpandConstant('{app}\\gentle-shell-server.exe'), False);"), /W12 .*post-install/);
  fails(mutate(ISS, "Restored := PreviousBackedUp and", "Restored := True and"), /W12 .*post-install/);
  fails(mutate(ISS, "  if InstallVerifyFailed then\n    Result := 1", "  if False then\n    Result := 1"), /W12 .*post-install/);
  fails(mutate(ISS, "'{#GetSHA256OfFile(ServerExe)}') = 0)", "'{#GetSHA256OfFile(SourceExe)}') = 0)"), /W12 .*post-install/);
  fails(mutate(ISS, "'{#GetSHA256OfFile(SourceExe)}') = 0) and", "'{#GetSHA256OfFile(ServerExe)}') = 0) and"), /W12 .*post-install/);
  fails(mutate(ISS, "(CompareText(GetSHA256OfFile(ExpandConstant('{app}\\0xenz0-dev-shell.exe')), '{#GetSHA256OfFile(SourceExe)}') = 0) and", "FileExists(ExpandConstant('{app}\\0xenz0-dev-shell.exe')) and"), /W12 .*post-install/);
  fails(mutate(ISS, "  except\n    Result := False;\n  end;\nend;\n\n// True when the pair", "  except\n    Result := True;\n  end;\nend;\n\n// True when the pair"), /W12 .*post-install/);
  fails(mutate(ISS, "  InstallVerifyFailed := True;\n", ""), /W12 .*post-install/);
  // a fresh install never claims a restore
  fails(mutate(ISS, "  else if PreviousBackedUp then\n    SuppressibleMsgBox('The update could not be completed and the previous version could not be restored automatically.", "  else if False then\n    SuppressibleMsgBox('The update could not be completed and the previous version could not be restored automatically."), /W12 .*post-install/);
  fails(mutate(ISS, "no earlier version had been saved to restore", "restored from previous"), /W12 .*post-install/);
  // the restored pair is hashed against what was recorded before the copy
  fails(mutate(ISS, "(CompareText(FileSha(ExpandConstant('{app}\\gentle-shell-server.exe')), PrevSrvSha) = 0);", "True;"), /W12 .*post-install/);
});

test("W3/W12: the post-install launch is skipped after a failed verification and still launches 0xenz0-dev-shell.exe", () => {
  assert.match(real(ISS), /^Filename: "\{app\}\\0xenz0-dev-shell\.exe"; Description: [^\n]*Flags: nowait postinstall skipifsilent; Check: InstallVerified$/m);
  fails(mutate(ISS, "skipifsilent; Check: InstallVerified", "skipifsilent"), /W12 .*launch/);
  fails(mutate(ISS, "function InstallVerified: Boolean;\nbegin\n  Result := not InstallVerifyFailed;", "function InstallVerified: Boolean;\nbegin\n  Result := True;"), /W12 .*launch/);
  fails(mutate(ISS, "Filename: \"{app}\\0xenz0-dev-shell.exe\"; Description", "Filename: \"{app}\\gentle-shell-gpui.exe\"; Description"), /W3 /);
});

test("W12: the recovery step is written in the ready memo and the finish page", () => {
  fails(mutate(ISS, "FinishedLabel=Setup has finished", "FinishedLabelX=Setup has finished"), /W12 .*recovery/);
  fails(mutate(ISS, "FinishedLabelNoIcons=Setup has finished installing [name] on your computer.%n%nIf this version does not work: close 0xenz0-dev, copy", "FinishedLabelNoIcons=Setup has finished installing [name] on your computer.%n%nclose 0xenz0-dev, copy"), /W12 .*recovery/);
  fails(mutate(ISS, "To go back, close 0xenz0-dev and copy that pair", "Nothing else to do with that pair"), /W12 .*recovery/);
});

test("W7: the recovery copy and its two staging folders may be deleted on uninstall, exact names only (never other files, never wildcards)", () => {
  assert.equal(run(REPO).code, 0);
  const iss = real(ISS);
  for (const f of ["previous", "previous.new", "previous.old"]) {
    assert.match(iss, new RegExp('Type: files; Name: "\\{app\\}\\\\' + f.replace(".", "\\.") + '\\\\0xenz0-dev-shell\\.exe"'));
    assert.match(iss, new RegExp('Type: dirifempty; Name: "\\{app\\}\\\\' + f.replace(".", "\\.") + '"'));
  }
  fails(mutate(ISS, "[UninstallDelete]\n", '[UninstallDelete]\nType: files; Name: "{app}\\previous\\settings.json"\n'), /W7 .*deletes more than/);
  fails(mutate(ISS, "[UninstallDelete]\n", '[UninstallDelete]\nType: files; Name: "{app}\\previous.old\\*.exe"\n'), /W7 .*deletes more than/);
  fails(mutate(ISS, "[UninstallDelete]\n", '[UninstallDelete]\nType: filesandordirs; Name: "{app}\\previous.old"\n'), /W7 .*deletes more than/);
  fails(mutate(ISS, "[UninstallDelete]\n", '[UninstallDelete]\nType: dirifempty; Name: "{app}"\n'), /W7 .*deletes more than/);
  fails(mutate(ISS, "[UninstallDelete]\n", '[UninstallDelete]\nType: dirifempty; Name: "{app}\\previous.other"\n'), /W7 .*deletes more than/);
});

test("W6: the product version stays the installer input, independent of the crate version", () => {
  const iss = real(ISS);
  assert.doesNotMatch(iss.split("\n").filter((l) => !l.startsWith(";")).join("\n"), /Cargo|CARGO_PKG|0\.\d+\.\d+/);
});

// W13: the workflow's safety properties; W14: NOTICE.txt and its installation.
test("W13: the real workflow passes and a missing one fails", () => {
  assert.equal(run(REPO).code, 0);
  fails(project((p, t) => (p === WF ? null : t)), /W13 .*file missing/);
});

test("W13: pull_request_target, broader permissions, release/tag tooling and secrets fail", () => {
  fails(mutate(WF, "on:\n  pull_request:", "on:\n  pull_request_target:\n    types: [opened]\n  pull_request:"), /W13 .*pull_request_target/);
  fails(mutate(WF, "permissions:\n  contents: read", "permissions:\n  contents: write"), /W13 .*permissions/);
  fails(mutate(WF, "permissions:\n  contents: read", "permissions: write-all"), /W13 .*permissions/);
  fails(mutate(WF, "permissions:\n  contents: read\n", "permissions:\n  contents: read\n  id-token: write\n"), /W13 .*permissions/);
  fails(mutate(WF, "    timeout-minutes: 45\n", "    timeout-minutes: 45\n    permissions:\n      contents: write\n"), /W13 .*permissions/);
  fails(mutate(WF, "permissions:\n  contents: read\n\nconcurrency", "concurrency"), /W13 .*permissions/);
  fails(mutate(WF, "run: node scripts/check-windows-installer.mjs", "run: gh release create v1.0.0"), /W13 .*release/);
  fails(mutate(WF, "run: node scripts/check-windows-installer.mjs", "run: git tag v1.0.0"), /W13 .*release/);
  fails(mutate(WF, "run: node scripts/check-windows-installer.mjs", "uses: softprops/action-gh-release@v2"), /W13 .*release/);
  fails(mutate(WF, "run: node scripts/check-windows-installer.mjs", "run: echo ${{ secrets.TOKEN }}"), /W13 .*secrets/);
});

test("W13: every third-party action is pinned to a full commit SHA", () => {
  fails(mutate(WF, "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1", "actions/checkout@v4"), /W13 .*not pinned/);
  fails(mutate(WF, "actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02", "actions/upload-artifact@main"), /W13 .*not pinned/);
  fails(mutate(WF, "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1", "actions/checkout@3d3c42e"), /W13 .*not pinned/);
});

test("W13: artifacts are uploaded only by the build-product job, which is manual and needs the QA job", () => {
  fails(mutate(WF, "      - name: Check the installer script\n", "      - uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02\n        with:\n          name: x\n          path: x\n      - name: Check the installer script\n"), /W13 .*upload/);
  fails(mutate(WF, "if: github.event_name == 'workflow_dispatch' && inputs.build_product\n", ""), /W13 .*build-product/);
  fails(mutate(WF, "needs: installer-qa", "needs: []"), /W13 .*build-product/);
  fails(mutate(WF, "retention-days: 14", "retention-days: 90"), /W13 .*retention/);
});

test("W13: triggers, timeouts, concurrency and the Windows runner are required", () => {
  fails(mutate(WF, '      - "packaging/windows/**"\n', ""), /W13 .*paths/);
  fails(mutate(WF, "  workflow_dispatch:\n", "  workflow_call:\n"), /W13 .*workflow_dispatch/);
  fails(mutate(WF, "    timeout-minutes: 45\n", ""), /W13 .*timeout-minutes/);
  fails(mutate(WF, "    timeout-minutes: 90\n", ""), /W13 .*timeout-minutes/);
  fails(mutate(WF, "cancel-in-progress: true", "cancel-in-progress: false"), /W13 .*cancel-in-progress/);
  fails(mutate(WF, "runs-on: windows-latest\n    timeout-minutes: 45", "runs-on: ubuntu-latest\n    timeout-minutes: 45"), /W13 .*windows-latest/);
});

test("W13: the Inno Setup download is pinned by SHA-256 and the minimum version is 6.4", () => {
  fails(mutate(WF, 'INNO_SHA256: "a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c"', 'INNO_SHA256: "abc"'), /W13 .*SHA-256/);
  fails(mutate(WF, 'INNO_VERSION: "6.7.4"', 'INNO_VERSION: "6.3.3"'), /W13 .*Inno Setup/);
  fails(mutate(WF, "-MinVersion 6.4.0", "-MinVersion 6.0.0"), /W13 .*6\.4/);
  fails(mutate(WF, "run: node scripts/check-windows-installer.mjs", "run: choco install innosetup"), /W13 .*package manager/);
  fails(mutate(ENSURE, "if ($actual -ne $Sha256) {", "if ($false) {"), /W13 .*fail closed/);
});

test("W14: NOTICE.txt is installed and says what it must, and claims nothing for the maintainer", () => {
  assert.equal(run(REPO).code, 0);
  fails(mutate(ISS, 'Source: "NOTICE.txt"; DestDir: "{app}"; Flags: ignoreversion\n', ""), /W14 .*installed/);
  fails(project((p, t) => (p === NOTICE ? null : t)), /W14 .*NOTICE\.txt: file missing/);
  fails(mutate(NOTICE, "Alan Buscaglia", "someone"), /W14 .*Alan Buscaglia/);
  fails(mutate(NOTICE, "70704573dabcf1d91cc6f12bdc9d2c7db8cbef25", "0000"), /W14 .*commit/);
  fails(mutate(NOTICE, "Copyright (c) 2023 LobeHub", "x"), /W14 .*LobeHub/);
  fails(mutate(NOTICE, "Copyright (c) 2026 0toshigami", "x"), /W14 .*0toshigami/);
  fails(mutate(NOTICE, "Copyright (c) 2020 Riey", "x"), /W14 .*Riey/);
  fails(mutate(NOTICE, "option-ext is licensed MPL-2.0", "option-ext is licensed MIT"), /W14 .*option-ext/);
  fails(mutate(NOTICE, "CREDITS.md", "credits"), /W14 .*CREDITS/);
  fails(mutate(NOTICE, "5. Contributors", "5. Contributors\n\nCopyright (c) 2026 Lorenzo Dalmau"), /W14 .*copyright/);
  fails(mutate(NOTICE, "5. Contributors", "5. Contributors\n\nCopyright (c) 2026 Somebody Else"), /W14 .*copyright/);
});

test("W15: UpdateReadyMemo keeps Inno's parameter names, never a Pascal keyword such as Type", () => {
  fails(mutate(ISS, "MemoTypeInfo", "Type"), /W15 .*UpdateReadyMemo/);
  fails(mutate(ISS, "MemoDirInfo", "Dir"), /W15 .*UpdateReadyMemo/);
});
