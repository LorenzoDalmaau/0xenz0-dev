# 0xenz0-dev Shell 1.0.0: release notes and procedures

Status: **candidate, not published.** No tag and no GitHub Release exist for it. This page is for the maintainer, who uses the app personally on Windows x64; the repository is private and nothing here is offered to anyone else. Tracking: issues #31 and #35.

## What it is

- A Windows x64 build of Gentle Shell GPUI, taken from upstream commit `70704573dabcf1d91cc6f12bdc9d2c7db8cbef25` (upstream release 0.1.35), with this fork's identity: executable `0xenz0-dev-shell.exe`, its own data folder and app id, the Cyber Nexus theme. Every upstream feature is kept, remote access and phone access included. On a fresh data folder they are **off** until you turn them on; **a remote option you already turned on is kept**, because the installed app reads the same data folder as your provisional build and honours what is saved there.
- The desktop app and its companion `gentle-shell-server.exe` ship together in one per-user installer, `0xenz0-dev-v<version>-windows-x64-setup.exe`, installed into `%LOCALAPPDATA%\Programs\0xenz0-dev`.
- **Two version numbers, on purpose.** The product version (1.0.0) is the installer's version only. The crates, the desktop app, the server and the CLI keep upstream's internal version (0.1.35), because the app compares it with the server's to decide when to restart an older server. Changing one without the other would break that.
- The in-app updater and automatic downloads are off. A new version is a new installer, downloaded by hand ([`install.md`](install.md#windows-installer-0xenz0-dev)).
- Fork-authored changes on top of upstream: the identity and data isolation ([`fork-identity.md`](fork-identity.md)), the companion-server boundary (the app runs only the server next to it, never a downloaded one), the installer with its upgrade safety, the hosted installer workflow and the license notice.

## Evidence

| Claim | Evidence |
| --- | --- |
| Upstream is integrated | PR #33 merged into `develop` (`8cdf2193`); required checks passed on it |
| Installer compiles | Inno Setup 6.7.1 on a GitHub-hosted Windows runner, exit code 0 |
| Installer behaves | Same runner, `windows-installer.yml`: 88 checks, 0 failures, using stand-in executables |
| Required checks on the merge | Windows Quality Gates, Localization, Identity, Dependency Security: green on the merged head |
| Windows dependency graph | 562 crates, every license allowed by `dependency-licenses.mjs`; no GPL family; MPL-2.0 only for `option-ext` (unmodified) |

What the runner QA showed: silent install; refusal with exit code 7, nothing changed and no process ended, while the app or server is in use or a session is open; `PATH` restored exactly; data folder identical after install, refusals and uninstall; `{app}\previous` holding the old pair byte for byte and a manual recovery putting it back.

## Not verified

Read this list before relying on the build.

- **Never exercised:** a real `gentle-shell-server` against the installer, the SHA-256 mismatch restore, a silent uninstall while the server runs, an install on a clean Windows, and a full pass of every app feature from the installed build (sign-ins, profiles, Engram, sessions). The final functional test is yours.
- **The upgrade is not atomic.** Setup checks that nothing is in use before copying, but a program started in that moment can leave a new app next to an old server. Setup detects it afterwards and tries to restore; use the rollback below if it does not.
- **Remote and phone access:** upstream's behaviour is unchanged, but this fork has not verified that a connected client is ended after its permission is revoked, nor that a push subscription is invalidated. Keep both off unless you need them, and never expose them publicly (no Tailscale Funnel). Setup steps: [`remote.md`](remote.md).
- **License:** upstream's README declares the code MIT, but upstream has no root `LICENSE` file and no copyright line, so the holder and year of the main code are unknown and none is claimed here (`NOTICE.txt` says so and credits the bundled MIT components). Dependency licenses are permissive, but their attribution texts are not reproduced. Because of this, **no binary is published**: it exists only as a private, short-lived artifact of the installer workflow.
- **Security advisories:** Dependabot alert 1 (`glib` 0.18.5) is open; the crate is not in the Windows build ([`security.md`](security.md#known-dependency-advisories)).
- **CI noise:** the upstream test `sessions::tests::a_delete_waits_for_every_tab_and_gentle_shell_running_the_session` fails now and then on hosted Windows runners (a process-id reuse race); re-running the job passes. It is upstream code and was left unchanged.

## Back up first

Close 0xenz0-dev and every agent, then copy these folders somewhere safe (a copy, not a move). They hold your conversations, profiles, sign-ins and memory; the installer never touches them, but a backup is what makes any step below reversible.

| What | Where |
| --- | --- |
| The app's data (workspaces, settings, companion state) | `%APPDATA%\0xenz0-dev-shell` |
| Gentle Shell's home, packages and settings | `%USERPROFILE%\.gentle-shell` and `%USERPROFILE%\.gentle-shell-bundle` |
| Pi's agent home (conversations, sign-ins) | `%USERPROFILE%\.pi\agent` |
| Engram memory | `%USERPROFILE%\.engram` (or the folder `ENGRAM_DATA_DIR` names) |

Keep the previous installer, if you have one, next to the backup.

## Install over your current provisional build

1. Download the installer and `SHA256SUMS.txt` from the **Windows installer** workflow run (Actions → Windows installer → the run → Artifacts; run it with *Run workflow* and `build_product` ticked). The artifact lasts 14 days.
2. Check the hash: `(Get-FileHash .\0xenz0-dev-v1.0.0-windows-x64-setup.exe -Algorithm SHA256).Hash` must equal the line in `SHA256SUMS.txt`.
3. Do the backup above. Close the provisional build, its server and anything that starts it automatically.
4. Run the installer. It is per user and asks for no administrator rights. Windows SmartScreen may warn, because the installer is not code-signed.
5. Start 0xenz0-dev from the Start menu. Open a workspace, start an agent, check the profile and the model, and check that your conversations and memory are there. If you had remote or phone access on, it comes back on with the saved setting: check Configuration → Remote access, and switch it off there if you do not want it before anything connects.
6. **Leave the provisional build, its shortcuts and its autostart entries in place** until step 5 passes. Remove them yourself afterwards; Setup removes none of them.

## Upgrade later

Download the new installer, check its hash, close 0xenz0-dev and all of its tabs, and run it over the existing install. Setup refuses, and tells you what to close, if an executable is in use or a session is open. Details and limits: [`install.md`](install.md#windows-installer-0xenz0-dev).

## Roll back

Pick the first level that fixes it.

1. **An update misbehaves.** Setup kept the previous pair in `{app}\previous`. Close 0xenz0-dev and copy `0xenz0-dev-shell.exe` and `gentle-shell-server.exe` from there over the files next to them, **both together**. Or run the previous installer again.
2. **The new install is unusable.** Uninstall it from Windows Settings → Apps. That removes the program, its `PATH` entry (only if Setup added it) and the recovery copies, never your data. Then go back to your provisional build, which you left in place.
3. **Data looks wrong.** Close everything and copy the backed-up folders back over the originals.

## Before publishing anything

Only the owner decides this. Before any GitHub Release or tag: settle the upstream copyright question or accept it in writing, confirm that a real install passes the functional test above, and merge `develop` into `main` through a reviewed pull request. This page does none of those.
