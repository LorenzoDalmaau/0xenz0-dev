; Windows installer for 0xenz0-dev (Inno Setup 6), Windows x64 only.
; Derived from the installer of Gentle Shell Desktop (gentle-shell-gpui) by
; Ismael Osuna / Gentleman-Programming, https://github.com/Gentleman-Programming/gentle-shell-gpui
; Upstream's attribution and licence notices stay with the code it came from.
;
; Per-user: no admin rights, installs into %LOCALAPPDATA%\Programs\0xenz0-dev.
; Upgrading installs in place over the same folder (same AppId, no side-by-side). Before any
; file changes Setup refuses, without stopping anything, when an exe is in use or when a
; read-only check (`gentle-shell-server status`, then `list --json` if a server answers; this fork's
; state folder only) reports sessions, and it copies the current exe pair into {app}\previous as the recovery copy. After the copy
; the installed pair must match the SHA-256 of the two exes given at build time, else the saved
; pair is restored. That needs Inno Setup 6.4+ (ISPP GetSHA256OfFile) and SourceExe/ServerExe
; paths that ISCC can open as given (absolute).
; Uninstalling removes the
; program only: conversations, profiles, sign-ins and memory live outside the
; install folder and are never touched. The in-app updater is off in this fork;
; new versions are downloaded by hand from the GitHub Releases page.
; Checked as text by scripts/check-windows-installer.mjs. Built with:
;   ISCC /DAppVersion=<product version> /DSourceExe=<path to 0xenz0-dev-shell.exe>
;        /DServerExe=<path to gentle-shell-server.exe>
;        /DOutputDir=<dir> /DIconFile=<path to icon.ico> installer.iss
; The server keeps upstream's binary name: Desktop, server and CLI stay compatible.
; Output: 0xenz0-dev-v<version>-windows-x64-setup.exe

#ifndef AppVersion
  #error AppVersion is required (/DAppVersion=...)
#endif

#ifndef ServerExe
  #error ServerExe is required (/DServerExe=...)
#endif

[Setup]
; Never change: Windows matches upgrades and the uninstaller by this id.
AppId={{0CC41F5A-4A0F-426C-AACC-A19FD99CBED9}
AppName=0xenz0-dev
AppVersion={#AppVersion}
AppVerName=0xenz0-dev {#AppVersion}
AppPublisher=0xenz0-dev
AppPublisherURL=https://github.com/LorenzoDalmaau/0xenz0-dev
AppSupportURL=https://github.com/LorenzoDalmaau/0xenz0-dev/issues
AppUpdatesURL=https://github.com/LorenzoDalmaau/0xenz0-dev/releases
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\0xenz0-dev
DisableProgramGroupPage=yes
DisableDirPage=auto
OutputDir={#OutputDir}
OutputBaseFilename=0xenz0-dev-v{#AppVersion}-windows-x64-setup
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\0xenz0-dev-shell.exe
UninstallDisplayName=0xenz0-dev
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
; Setup never closes, kills or restarts anything and never restarts Windows:
; with CloseApplications=yes (the default) Inno's Restart Manager closes any
; application using a file it replaces, silently when Setup is silent. Instead
; PrepareToInstall and InitializeUninstall (see [Code]) refuse, before any file
; is changed, when an exe in {app} is in use. The user closes it and retries.
CloseApplications=no
RestartApplications=no
RestartIfNeededByRun=no
; `gsd` goes on the user PATH: tell running programs the environment changed.
ChangesEnvironment=yes

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SourceExe}"; DestDir: "{app}"; Flags: ignoreversion
; The server this machine's agents run in, so they outlive the app. Setup never
; stops it: the state folder it keeps its endpoint in is shared by every
; 0xenz0-dev install, so a running server cannot be shown to belong to {app}.
; If gentle-shell-server.exe from {app} is running, it must be closed by the
; user before installing or uninstalling (see UpdateReadyMemo), or its file is
; left in use.
Source: "{#ServerExe}"; DestDir: "{app}"; Flags: ignoreversion
; `gsd`: open 0xenz0-dev from any terminal folder (see crates/app/src/platform/gsd.rs).
Source: "gsd.cmd"; DestDir: "{app}\bin"; Flags: ignoreversion
; Attribution and license notices for the code and bundled components (see the file).
Source: "NOTICE.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\0xenz0-dev"; Filename: "{app}\0xenz0-dev-shell.exe"
Name: "{autodesktop}\0xenz0-dev"; Filename: "{app}\0xenz0-dev-shell.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\0xenz0-dev-shell.exe"; Description: "{cm:LaunchProgram,0xenz0-dev}"; Flags: nowait postinstall skipifsilent; Check: InstallVerified

[Messages]
; The recovery step, on the finish page of every install and update.
FinishedLabel=Setup has finished installing [name] on your computer.%n%nIf this version does not work: close 0xenz0-dev, copy 0xenz0-dev-shell.exe and gentle-shell-server.exe (both together) from the previous folder inside the install folder back over the files next to it, or run the previous installer again. Your conversations, profiles and sign-ins are not touched either way.
FinishedLabelNoIcons=Setup has finished installing [name] on your computer.%n%nIf this version does not work: close 0xenz0-dev, copy 0xenz0-dev-shell.exe and gentle-shell-server.exe (both together) from the previous folder inside the install folder back over the files next to it, or run the previous installer again. Your conversations, profiles and sign-ins are not touched either way.

[UninstallDelete]
; The previous exe an in-app update leaves until the next start.
Type: files; Name: "{app}\0xenz0-dev-shell.exe.old"
Type: files; Name: "{app}\gentle-shell-server.exe.old"
; The recovery copy of the previous exe pair (see BackupCurrentPair): program files only.
Type: files; Name: "{app}\previous\0xenz0-dev-shell.exe"
Type: files; Name: "{app}\previous\gentle-shell-server.exe"
Type: dirifempty; Name: "{app}\previous"
; Folders a failed backup can leave behind (exact names, the same two exes only).
Type: files; Name: "{app}\previous.new\0xenz0-dev-shell.exe"
Type: files; Name: "{app}\previous.new\gentle-shell-server.exe"
Type: dirifempty; Name: "{app}\previous.new"
Type: files; Name: "{app}\previous.old\0xenz0-dev-shell.exe"
Type: files; Name: "{app}\previous.old\gentle-shell-server.exe"
Type: dirifempty; Name: "{app}\previous.old"

[Registry]
; Written first, and only when {app}\bin is not on the PATH yet: proves this
; installation added the entry. A PATH entry that was already there is never ours to remove.
Root: HKCU; Subkey: "Software\0xenz0-dev"; ValueType: string; ValueName: "PathEntryAddedByInstaller"; ValueData: "{app}\bin"; Flags: uninsdeletevalue uninsdeletekeyifempty; Check: NeedsAddPath(ExpandConstant('{app}\bin'))
; Written only when the Path value does not exist yet: proves this installation also created the value, so
; uninstall may delete it again (and only if nothing else is left in it).
Root: HKCU; Subkey: "Software\0xenz0-dev"; ValueType: string; ValueName: "PathValueCreatedByInstaller"; ValueData: "1"; Flags: uninsdeletevalue uninsdeletekeyifempty; Check: PathValueIsAbsent
; Append {app}\bin to the user PATH once; the uninstaller takes it out again only if the lines above recorded it.
; preservestringtype keeps an existing REG_SZ / REG_EXPAND_SZ type (an absent value is created as REG_EXPAND_SZ);
; AppendedPath gives the new data without a leading ";" when the value is absent or empty.
; NeedsAddPath leaves a Path of any other type, or one that cannot be read, alone.
Root: HKCU; Subkey: "Environment"; ValueType: expandsz; ValueName: "Path"; ValueData: "{code:AppendedPath}"; Flags: preservestringtype; Check: NeedsAddPath(ExpandConstant('{app}\bin'))


[Code]
function CreateFileW(Name: String; Access, Share: LongWord; Security: Longint;
  Disposition, Flags: LongWord; Template: Longint): Longint;
  external 'CreateFileW@kernel32.dll stdcall';
function CloseHandle(Handle: Longint): Boolean;
  external 'CloseHandle@kernel32.dll stdcall';

// True when Name (an exe inside {app}) exists and cannot be opened for writing
// with no sharing, which is what replacing or deleting it needs: a running exe
// and one another program holds open both fail. Opens the existing file only
// (OPEN_EXISTING = 3, GENERIC_WRITE = $40000000, share 0): nothing is created,
// truncated or written, and the handle is closed at once. Fails closed: any
// open error counts as in use.
function AppFileInUse(Name: string): Boolean;
var
  Path: string;
  Handle: Longint;
begin
  Result := False;
  Path := ExpandConstant('{app}\' + Name);
  if not FileExists(Path) then
    exit;
  Handle := CreateFileW(Path, $40000000, 0, 0, 3, 0, 0);
  if Handle = -1 then
    Result := True
  else
    CloseHandle(Handle);
end;

var
  // True once this run copied the current exe pair into {app}\previous: only then may the
  // post-install check restore from it (an older backup is never trusted for a different pair).
  PreviousBackedUp: Boolean;
  InstallVerifyFailed: Boolean;
  // SHA-256 of the exe pair as it was before this run replaced it (set by BackupCurrentPair).
  PrevAppSha, PrevSrvSha: string;

// A previous install of this product: its own uninstall entry (same AppId, per-user so HKCU)
// or either of its exes already in {app}. Gentle Shell's own install has another AppId and
// another folder, so it never matches.
function PreviousInstallFound: Boolean;
begin
  Result := RegKeyExists(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{0CC41F5A-4A0F-426C-AACC-A19FD99CBED9}_is1') or
    FileExists(ExpandConstant('{app}\0xenz0-dev-shell.exe')) or
    FileExists(ExpandConstant('{app}\gentle-shell-server.exe'));
end;

function ServerExePath: string;
begin
  Result := ExpandConstant('{app}\gentle-shell-server.exe');
end;

function StateFolder: string;
begin
  Result := ExpandConstant('{userappdata}\0xenz0-dev-shell\server');
end;

function SessionsOutFile: string;
begin
  Result := ExpandConstant('{tmp}\0xenz0-dev-sessions.txt');
end;

// The only place Setup starts a program: the existing server exe of {app} with one of two
// read-only commands, `status` or `list --json` (the callers below pass those literals and
// nothing else); neither starts a server and neither stops one. cmd.exe sets
// GENTLE_SHELL_SERVER_DIR for the child and redirects stdout and stderr to a file under {tmp}
// because Exec has no environment parameter and does not capture output (/V:OFF: no `!`
// expansion; a `%` in a path cannot be quoted for cmd.exe, which the caller refuses first).
// True only when the program ran, exited with 0 and its output was read; Listed is that
// output, trimmed.
function RunServerCommand(Command: string; var Listed: string): Boolean;
var
  Params: string;
  Raw: AnsiString;
  Code: Integer;
begin
  Result := False;
  Listed := '';
  Params := '/D /V:OFF /S /C "set "GENTLE_SHELL_SERVER_DIR=' + StateFolder + '" && "' + ServerExePath +
    '" ' + Command + ' > "' + SessionsOutFile + '" 2>&1"';
  if Exec(ExpandConstant('{cmd}'), Params, '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0) and
     LoadStringFromFile(SessionsOutFile, Raw) then
  begin
    Listed := Trim(String(Raw));
    Result := True;
  end;
end;

// Read-only check for open sessions; '' means none (or nothing of ours that could hold any),
// anything else is the reason to refuse. Two steps, because `status` alone is not enough: it
// reads only the first message the server sends and counts zero sessions when that is not the
// session list, so it can print `0 session(s)` with live sessions. So `status` only tells
// whether a server answers: `not running (...)` (exit 0, also with a stale server.port left by
// a server that did not exit cleanly) lets Setup go on; `running; endpoint ...` is followed by
// `list --json`, which waits for the real session list, and only an empty list (`[]`, exit 0)
// lets Setup go on. A failure of either command, or an answer that is neither, refuses.
// The server is pointed at this fork's own state folder (the folder 0xenz0-dev uses unless
// GENTLE_SHELL_GPUI_DATA_DIR moves it); when that variable is set in Setup's environment the
// right folder cannot be known from here, so Setup does not guess and asks to unset it or to
// close 0xenz0-dev. Known gap, the reverse: an app started with that variable while Setup runs
// without it uses another state folder that is not looked at here; the exe-in-use probe above
// is then the only guard.
function ActiveSessionsMessage: String;
var
  Listed: string;
begin
  Result := '';
  if not FileExists(ServerExePath) then
    exit;
  if GetEnv('GENTLE_SHELL_GPUI_DATA_DIR') <> '' then
  begin
    Result := 'Setup could not check whether 0xenz0-dev has open sessions: GENTLE_SHELL_GPUI_DATA_DIR is set in this environment. Unset it, or close 0xenz0-dev with all its tabs and agent sessions, and run Setup again; nothing was changed.';
    exit;
  end;
  if Pos('%', ServerExePath + StateFolder + SessionsOutFile) > 0 then
  begin
    Result := 'Setup could not check whether 0xenz0-dev has open sessions because a folder name contains a percent sign. Close 0xenz0-dev with all its tabs and agent sessions, and run Setup again; nothing was changed.';
    exit;
  end;
  if not RunServerCommand('status', Listed) then
  begin
    Result := 'Setup could not check whether 0xenz0-dev has open sessions. Close 0xenz0-dev, with all its tabs and agent sessions, and run Setup again; nothing was changed.';
    exit;
  end;
  if Copy(Listed, 1, 11) = 'not running' then
    exit;
  if Copy(Listed, 1, 18) <> 'running; endpoint ' then
  begin
    Result := 'Setup could not read the answer about open 0xenz0-dev sessions. Close 0xenz0-dev, with all its tabs and agent sessions, and run Setup again; nothing was changed.';
    exit;
  end;
  if not RunServerCommand('list --json', Listed) then
  begin
    Result := 'Setup could not list the open 0xenz0-dev sessions. Close 0xenz0-dev, with all its tabs and agent sessions, and run Setup again; nothing was changed.';
    exit;
  end;
  if Listed = '[]' then
    exit;
  if (Length(Listed) > 1) and (Listed[1] = '[') then
    Result := '0xenz0-dev has open sessions. Close all its tabs and agent sessions, wait a few seconds, and run Setup again; nothing was changed.'
  else
    Result := 'Setup could not read the list of open 0xenz0-dev sessions. Close 0xenz0-dev, with all its tabs and agent sessions, and run Setup again; nothing was changed.';
end;

// SHA-256 of a file, or '' when it cannot be read (GetSHA256OfFile raises on failure).
function FileSha(Path: string): string;
begin
  try
    Result := GetSHA256OfFile(Path);
  except
    Result := '';
  end;
end;

// Recovery copy: the current exe pair into {app}\previous, replacing an older backup, only
// when both exes exist. Program files only; no user data is ever written there. The pair is
// staged in {app}\previous.new and checked against the SHA-256 of the originals; the older
// backup is moved aside to previous.old and put back if the swap fails, so a failure leaves
// the older backup as it was. previous.old is only ever deleted while previous exists; if a
// failed run left previous.old without previous, it is renamed back to previous first (it
// then is the only backup there is). Every step is checked. Leftover previous.new folders of a
// failed run are removed by the next run. '' on success.
function BackupCurrentPair: String;
var
  Dir, Stage, Old: string;
begin
  Result := '';
  PreviousBackedUp := False;
  Dir := ExpandConstant('{app}\previous');
  Stage := ExpandConstant('{app}\previous.new');
  Old := ExpandConstant('{app}\previous.old');
  if DirExists(Old) and not DirExists(Dir) then
  begin
    if not RenameFile(Old, Dir) then
    begin
      Result := 'Setup could not put the earlier recovery copy of 0xenz0-dev back from the previous.old folder inside the install folder; nothing was changed.';
      exit;
    end;
  end;
  if not (FileExists(ExpandConstant('{app}\0xenz0-dev-shell.exe')) and FileExists(ExpandConstant('{app}\gentle-shell-server.exe'))) then
    exit;
  PrevAppSha := FileSha(ExpandConstant('{app}\0xenz0-dev-shell.exe'));
  PrevSrvSha := FileSha(ExpandConstant('{app}\gentle-shell-server.exe'));
  DelTree(Stage, True, True, True);
  if DirExists(Old) and DirExists(Dir) then
    DelTree(Old, True, True, True);
  if (PrevAppSha = '') or (PrevSrvSha = '') or not ForceDirectories(Stage) or
     not FileCopy(ExpandConstant('{app}\0xenz0-dev-shell.exe'), Stage + '\0xenz0-dev-shell.exe', False) or
     not FileCopy(ExpandConstant('{app}\gentle-shell-server.exe'), Stage + '\gentle-shell-server.exe', False) or
     (CompareText(FileSha(Stage + '\0xenz0-dev-shell.exe'), PrevAppSha) <> 0) or
     (CompareText(FileSha(Stage + '\gentle-shell-server.exe'), PrevSrvSha) <> 0) then
  begin
    Result := 'Setup could not save the current 0xenz0-dev files for recovery; nothing was changed and any earlier recovery copy is intact.';
    exit;
  end;
  if DirExists(Dir) and not RenameFile(Dir, Old) then
  begin
    Result := 'Setup could not replace the earlier recovery copy of 0xenz0-dev; nothing was changed and that copy is intact.';
    exit;
  end;
  if not RenameFile(Stage, Dir) then
  begin
    if DirExists(Old) and not RenameFile(Old, Dir) then
      Result := 'Setup could not save the current 0xenz0-dev files for recovery, and the earlier recovery copy was left in the previous.old folder inside the install folder; nothing else was changed.'
    else
      Result := 'Setup could not save the current 0xenz0-dev files for recovery; nothing was changed and any earlier recovery copy is intact.';
    exit;
  end;
  if DirExists(Dir) then
    DelTree(Old, True, True, True);
  PreviousBackedUp := True;
end;

// True only when the pair now in {app} is byte for byte the pair this Setup was built with
// (SHA-256 of the two exes, computed by the preprocessor at compile time; Setup copies them
// unchanged), so a mixed pair, an old file left behind by a failed or ignored copy, or a
// missing file all fail. Needs Inno Setup 6.4 or newer to compile (ISPP GetSHA256OfFile);
// older versions stop the build instead of silently weakening the check.
function PairInstalled: Boolean;
begin
  Result := False;
  if not (FileExists(ExpandConstant('{app}\0xenz0-dev-shell.exe')) and FileExists(ExpandConstant('{app}\gentle-shell-server.exe'))) then
    exit;
  try
    Result := (CompareText(GetSHA256OfFile(ExpandConstant('{app}\0xenz0-dev-shell.exe')), '{#GetSHA256OfFile(SourceExe)}') = 0) and
      (CompareText(GetSHA256OfFile(ExpandConstant('{app}\gentle-shell-server.exe')), '{#GetSHA256OfFile(ServerExe)}') = 0);
  except
    Result := False;
  end;
end;

// True when the pair in {app} is the pair saved by BackupCurrentPair (its SHA-256 recorded
// before it was copied).
function RestoredPairMatches: Boolean;
begin
  Result := (PrevAppSha <> '') and (PrevSrvSha <> '') and
    (CompareText(FileSha(ExpandConstant('{app}\0xenz0-dev-shell.exe')), PrevAppSha) = 0) and
    (CompareText(FileSha(ExpandConstant('{app}\gentle-shell-server.exe')), PrevSrvSha) = 0);
end;

// After the files are copied: the new pair must be there, both files. If not, the pair saved by
// this run is copied back (and checked against its recorded SHA-256) and Setup reports failure
// with a non-zero exit code (GetCustomSetupExitCode); the post-install launch is skipped
// (InstallVerified). Abort cannot end Setup from ssPostInstall (Inno documents it only for
// ssInstall and earlier events), so the failure is reported instead; Setup finishes, it is not
// rolled back. Without a saved pair (fresh install) nothing is claimed restored.
procedure CurStepChanged(CurStep: TSetupStep);
var
  Restored: Boolean;
begin
  if CurStep <> ssPostInstall then
    exit;
  if PairInstalled then
    exit;
  InstallVerifyFailed := True;
  Restored := PreviousBackedUp and
    FileCopy(ExpandConstant('{app}\previous\0xenz0-dev-shell.exe'), ExpandConstant('{app}\0xenz0-dev-shell.exe'), False) and
    FileCopy(ExpandConstant('{app}\previous\gentle-shell-server.exe'), ExpandConstant('{app}\gentle-shell-server.exe'), False) and
    RestoredPairMatches;
  if Restored then
    SuppressibleMsgBox('The update could not be completed: the new 0xenz0-dev-shell.exe and gentle-shell-server.exe pair is not fully installed. The previous version was restored from the previous folder inside the install folder. Close 0xenz0-dev and run Setup again.', mbError, MB_OK, IDOK)
  else if PreviousBackedUp then
    SuppressibleMsgBox('The update could not be completed and the previous version could not be restored automatically. Close 0xenz0-dev, then copy 0xenz0-dev-shell.exe and gentle-shell-server.exe (both together) from the previous folder inside the install folder back over the files next to it, or run the previous installer again.', mbError, MB_OK, IDOK)
  else
    SuppressibleMsgBox('The installation could not be completed: the installed 0xenz0-dev-shell.exe and gentle-shell-server.exe do not match this installer, and no earlier version had been saved to restore. Close 0xenz0-dev and run Setup again.', mbError, MB_OK, IDOK);
end;

// Check for the [Run] launch entry: never start the app after a failed verification.
function InstallVerified: Boolean;
begin
  Result := not InstallVerifyFailed;
end;

function GetCustomSetupExitCode: Integer;
begin
  if InstallVerifyFailed then
    Result := 1
  else
    Result := 0;
end;

// Setup never runs `gentle-shell-server stop` nor kills or closes a process:
// the default state folder (%APPDATA%\0xenz0-dev-shell\server) can belong to
// a server of another install folder, and ownership by {app} cannot be proven
// from here. The user closes the apps instead.
function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  Result := '';
  if MemoDirInfo <> '' then
    Result := MemoDirInfo + NewLine + NewLine;
  if MemoTasksInfo <> '' then
    Result := Result + MemoTasksInfo + NewLine + NewLine;
  Result := Result + 'Before continuing, close 0xenz0-dev and its background server (gentle-shell-server.exe).' + NewLine +
    'Setup will not close or stop any process: if either is in use, or 0xenz0-dev still has open sessions, it stops before changing any file.' + NewLine + NewLine +
    'The current 0xenz0-dev-shell.exe and gentle-shell-server.exe are copied to the previous folder inside the install folder first. To go back, close 0xenz0-dev and copy that pair (both together) over the files next to it, or run the previous installer again.';
end;

// Runs before any file is changed. A non empty result stops Setup here, also
// when silent (it exits with Inno's dedicated code); no restart is requested.
function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  NeedsRestart := False;
  Result := '';
  if AppFileInUse('0xenz0-dev-shell.exe') then
    Result := '0xenz0-dev is running from the install folder. Close it and run Setup again; nothing was changed.'
  else if AppFileInUse('gentle-shell-server.exe') then
    Result := 'The 0xenz0-dev background server (gentle-shell-server.exe) is running from the install folder. Close it and run Setup again; nothing was changed.'
  else if PreviousInstallFound then
  begin
    Result := ActiveSessionsMessage;
    if Result = '' then
      Result := BackupCurrentPair;
  end;
end;

// Runs before the uninstaller changes anything; False aborts it, also when silent.
// SuppressibleMsgBox, not MsgBox: Inno documents MsgBox as not suppressible by
// /SUPPRESSMSGBOXES, so a silent uninstall would wait for a click.
function InitializeUninstall: Boolean;
begin
  Result := True;
  if AppFileInUse('0xenz0-dev-shell.exe') or AppFileInUse('gentle-shell-server.exe') then
  begin
    SuppressibleMsgBox('0xenz0-dev or its background server (gentle-shell-server.exe) is running from the install folder. Close it and run the uninstaller again; nothing was changed.', mbError, MB_OK, IDOK);
    Result := False;
  end;
end;

function NeedRestart: Boolean;
begin
  Result := False;
end;

function UninstallNeedRestart: Boolean;
begin
  Result := False;
end;

function PathHasEntry(Path, Entry: string): Boolean;
begin
  Result := Pos(';' + Uppercase(Entry) + ';', ';' + Uppercase(Path) + ';') > 0;
end;

// Fail closed: a Path that exists but cannot be read as REG_SZ / REG_EXPAND_SZ
// (another type, or an error) is never changed.
function NeedsAddPath(Entry: string): Boolean;
var
  Path: string;
begin
  Result := False;
  if RegValueExists(HKCU, 'Environment', 'Path') then
  begin
    if not RegQueryStringValue(HKCU, 'Environment', 'Path', Path) then
      exit;
    Result := not PathHasEntry(Path, Entry);
  end
  else
    Result := True;
end;

function PathValueIsAbsent: Boolean;
begin
  Result := not RegValueExists(HKCU, 'Environment', 'Path');
end;

// The data for Path: the existing value, then ";" and the entry; the entry alone
// when the value is absent or empty (no empty leading entry).
function AppendedPath(Param: string): string;
var
  Path: string;
begin
  if not RegQueryStringValue(HKCU, 'Environment', 'Path', Path) then
    Path := '';
  if Path = '' then
    Result := ExpandConstant('{app}\bin')
  else
    Result := Path + ';' + ExpandConstant('{app}\bin');
end;

// Takes the first whole {app}\bin entry out of a PATH value (case-insensitive)
// and leaves every other entry exactly as it was. The installer appended its
// entry last and only when none existed, so the first match is the one it
// added and a later duplicate the user made afterwards stays.
function RemovePathEntry(Path, Entry: string): string;
var
  Key: string;
  P: Integer;
begin
  Result := ';' + Path + ';';
  Key := ';' + Uppercase(Entry) + ';';
  P := Pos(Key, Uppercase(Result));
  if P > 0 then
    Delete(Result, P, Length(Entry) + 1);
  Result := Copy(Result, 2, Length(Result) - 2);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Path, NewPath, Added, Created: string;
begin
  if CurUninstallStep <> usUninstall then
    exit;
  // Absent, unreadable or not REG_SZ / REG_EXPAND_SZ: nothing to remove, nothing is written.
  if not RegQueryStringValue(HKCU, 'Environment', 'Path', Path) then
    exit;
  // Only an entry this installation recorded adding; a preexisting one stays.
  if not RegQueryStringValue(HKCU, 'Software\0xenz0-dev', 'PathEntryAddedByInstaller', Added) then
    exit;
  if CompareText(Added, ExpandConstant('{app}\bin')) <> 0 then
    exit;
  NewPath := RemovePathEntry(Path, ExpandConstant('{app}\bin'));
  if NewPath = Path then
    exit;
  Created := '';
  RegQueryStringValue(HKCU, 'Software\0xenz0-dev', 'PathValueCreatedByInstaller', Created);
  // RegWriteStringValue keeps an existing REG_EXPAND_SZ and writes REG_SZ over REG_SZ, so the type stays as it
  // is now. The value is deleted only when this installation created it and nothing else is left in it.
  if (NewPath = '') and (Created = '1') then
    RegDeleteValue(HKCU, 'Environment', 'Path')
  else
    RegWriteStringValue(HKCU, 'Environment', 'Path', NewPath);
end;
