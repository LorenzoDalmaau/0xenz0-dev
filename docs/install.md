<a id="top"></a>

# Install

How to install, run and update the Gentle Shell app. The [README](../README.md) has the short version; [Features](features.md) covers what the app does.

## Requirements

- Gentle Shell: `npm install -g gentle-pi --allow-scripts=gentle-pi` (npm 11 blocks its postinstall otherwise), then `gentle-shell setup` once. Setup installs Engram through Homebrew; on macOS that may first need `brew trust gentleman-programming/tap`. On Windows, a Gentle Shell installed from the `gentle-ai` TUI (`%LOCALAPPDATA%\gentle-shell\install`) is found and used as it is, with its own Node, homes and config; gentle-ai keeps updating it.
- Node.js on your PATH (not needed for gentle-ai's managed install on Windows). The app merges in your login shell's PATH, so nvm, fnm and mise work even when you launch the app from Finder; on Windows it reads the PATH saved in the registry, so tools installed after the app started are found too.
- Rust 1.88 or newer.
- Linux also needs the GPUI system libraries, WebKitGTK (the in-app browser) and GStreamer (video backgrounds), for example on Debian or Ubuntu: `libxkbcommon-dev libxkbcommon-x11-dev libwayland-dev libvulkan-dev libx11-xcb-dev libxcb1-dev libfontconfig-dev libfreetype-dev libwebkit2gtk-4.1-dev libgtk-3-dev libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev`.

## First run — Setup checks what's missing

On first launch, or whenever something required is missing, a setup screen checks what the app needs on this system: Node.js ≥ 22.19 with npm, Go on Windows (gentle-pi builds Gentle AI with it), Gentle Shell (`gentle-pi`, with Pi inside), its one-time setup, and a signed-in provider; then Git, and optionally Engram (memory). What can be installed without your password is installed in place with a live log: Node 22 LTS from nodejs.org (checksum-verified) into the app's own folder when yours is missing or too old, gentle-pi into a user-owned npm prefix when the global one needs root, and Gentle Shell's setup itself. What needs `sudo` or an interactive login opens in a terminal tab with the command typed. Nothing touches your system Node or shell profile: the app adds its folders to the PATH it gives Gentle Shell. Install everything runs the missing steps in order; tabs that couldn't start retry once it's done. A step just installed shows Checking until the app has looked at it again; Node's first run gets two minutes to answer (an antivirus may scan the new files first), and a tool that doesn't answer in time is reported as such, not as missing. While it installs, no agent tab starts (it says "Waiting for setup to finish…"): Gentle Shell would set its home up a second time alongside. Reopen it any time from ⌘K → Setup & requirements or Configuration → Gentle Shell.

## Easiest: download a release

Download the asset for your system from [Releases](https://github.com/Gentleman-Programming/gentle-shell-gpui/releases) (names under [Packages and releases](#packages-and-releases)).

- **macOS:** open `gentle-shell-gpui-<version>-macos-aarch64.dmg` (Apple silicon) or `…-macos-x86_64.dmg` (Intel) and drag **Gentle Shell** onto **Applications**. The app is ad-hoc signed, not notarized, so the first launch is blocked: right-click the app → **Open** → **Open**, or allow it in System Settings → Privacy & Security → **Open Anyway**. From a terminal, `xattr -dr com.apple.quarantine /Applications/"Gentle Shell.app"` does the same. Later versions install from inside the app ([Updating the app](#updating-the-app)).
- **Windows (0xenz0-dev fork):** run `0xenz0-dev-v<version>-windows-x64-setup.exe` from this repository's releases; see [Windows installer (0xenz0-dev)](#windows-installer-0xenz0-dev). The rest of this bullet describes upstream's installer: it installs for your user only, adds a Start menu entry (and the desktop if you tick it) and the `gsd` command on your user PATH, and installing a newer setup over it upgrades in place. SmartScreen may warn about an unknown publisher: **More info** → **Run anyway**. Windows release builds link the MSVC C runtime statically, so no separate Visual C++ Redistributable is needed. The in-app browser uses the Microsoft Edge WebView2 Runtime, which Windows 11 and updated Windows 10 already have.
- **Linux:** extract the tarball and run `gentle-shell-gpui-<version>/gentle-shell-gpui`. Open the command palette (Ctrl+K) and choose **Install desktop entry** to add the app and its icon to your launcher. Choose **Remove desktop entry** to remove the app-managed launcher and icon. A matching older, unmarked launcher and an existing unmarked icon are left in place; files that conflict with the installation are not overwritten. The app links WebKitGTK 4.1 for its in-app browser: on Debian or Ubuntu (22.04 or newer) `sudo apt install libwebkit2gtk-4.1-0` if it isn't installed yet. Video theme backgrounds play through GStreamer, which WebKitGTK already brings: WebM (VP8/VP9) needs `gstreamer1.0-plugins-good`, MP4/MOV with H.264 or HEVC also `gstreamer1.0-libav`.

## From source (no release installed)

1. Install the [requirements](#requirements): Gentle Shell, Node.js, Rust (`curl https://sh.rustup.rs -sSf | sh`), and on Linux the system libraries.
2. Build and run:

   ```bash
   git clone https://github.com/Gentleman-Programming/gentle-shell-gpui.git
   cd gentle-shell-gpui
   cargo run --release -- .
   ```

   The first build takes a few minutes. `.` opens the current folder as a workspace; pass any folder instead, or nothing to reopen the last workspace (with none saved, the folder explorer opens to pick one). `--prompt "first message"` starts a new agent tab with that message.
3. Optional, macOS: to run it as a normal app (rose icon in the Dock, Finder, Spotlight), bundle it and copy it to `~/Applications`:

   ```bash
   packaging/macos/bundle.sh aarch64-apple-darwin 0.1.0   # x86_64-apple-darwin on Intel
   cp -R "dist/Gentle Shell.app" ~/Applications/
   open ~/Applications/"Gentle Shell.app"
   ```

A build from source never updates itself; `git pull` and run `cargo run --release` again.

## Options

```bash
cargo run --release -- [FOLDER] [--prompt "first message"]
```

| Variable | Effect |
| --- | --- |
| `GENTLE_SHELL_BIN` | Path of the launcher to use instead of `gentle-shell` on `PATH`. |
| `GENTLE_SHELL_ARGS` | Launcher options placed before `--mode rpc`, such as `--link` or `--home "<dir>"` (quote paths with spaces). The app also uses them to find `auth.json` and the config home. |

Only one app runs per user, whatever the build: a second launch hands its folder and `--prompt` to the running window and exits.

Gentle Shell's own variables (`GENTLE_PI_CONFIG_HOME`, `GENTLE_SHELL_NO_AUTO_SETUP`, provider API keys, and the rest) pass through to the backend.

## Updating the app

On startup (at most every 6 hours) the app checks this repo's GitHub releases and shows an **Update** pill in the title bar when a newer version exists. Configuration → App shows the current version and has Check for updates, Release notes, **Download & install** and Skip this version. Nothing installs without your click; the download is verified against the release's `SHA256SUMS` first. Then **Restart now** saves your workspaces, quits and opens the new version.

- macOS: the `.app` is replaced in place; if its folder isn't writable (e.g. `/Applications` without permission) the app says so. Builds run with `cargo run` don't self-update.
- Windows: the old exe is kept as `gentle-shell-gpui.exe.old` until the next start.
- Linux: the binary is replaced in place, keeping its permissions.

The check cache and the skipped version are in `<data dir>/0xenz0-dev-shell/app-update.json`.

**0xenz0-dev:** this fork ships with the app updater turned off (no check, no download, no file touched) until it has its own release pipeline; Configuration → App says so. See [`fork-identity.md`](fork-identity.md).

<a id="packages-and-releases"></a>

## Windows installer (0xenz0-dev)

This fork ships its own Windows x64 installer, `packaging/windows/installer.iss`. It is for the maintainer's personal use: releases live in this repository's private GitHub Releases, and the installer is not offered to the public. Installing on a completely clean Windows (no Node, Git or Gentle Shell yet) has **not been validated**: it is a recorded pending limitation. The installer only places 0xenz0-dev and its server; the first-run setup screen installs the rest as described in [First run](#first-run--setup-checks-whats-missing).

**Build it** (Inno Setup **6.4 or newer** is required: the script verifies the installed files with `GetSHA256OfFile`, new in 6.4). All paths must be absolute, because ISCC resolves them from its own folder:

```powershell
cargo --config packaging/windows/cargo-config.toml build --locked --profile dist --target x86_64-pc-windows-msvc -p gentle-shell-gpui -p gentle-shell-server
$root = (Get-Location).Path
ISCC /DAppVersion=1.0.0 `
  "/DSourceExe=$root\target\x86_64-pc-windows-msvc\dist\0xenz0-dev-shell.exe" `
  "/DServerExe=$root\target\x86_64-pc-windows-msvc\dist\gentle-shell-server.exe" `
  "/DOutputDir=$root\dist" `
  "/DIconFile=$root\packaging\icons\0xenz0-dev-shell.ico" `
  packaging\windows\installer.iss
```

The output is `dist\0xenz0-dev-v<version>-windows-x64-setup.exe`. `AppVersion` is the product version and is independent of the crate version; the server keeps upstream's name (`gentle-shell-server.exe`) so Desktop, server and CLI stay compatible. The **Windows installer** workflow (`.github/workflows/windows-installer.yml`) does the same on a GitHub-hosted runner: pull requests only run the installer QA with stand-in executables; **Run workflow** with `build_product` ticked builds the real pair and uploads the installer, `SHA256SUMS.txt`, `dependency-licenses.txt` and `BUILD-INFO.txt` as a 14-day artifact. It never creates a tag or a release; publishing stays a manual, approved step.

**Install.** Setup is per user (no administrator rights): it installs into `%LOCALAPPDATA%\Programs\0xenz0-dev` (the Start menu entry, an optional desktop icon, `{app}\NOTICE.txt` and the `gsd` command on the user PATH included) and registers an uninstaller under Apps → Installed apps. It is Windows x64 only. It uses the fork's own AppId, so it never touches an installed upstream Gentle Shell.

**Upgrade by hand.** There is no automatic updater: download the new installer from the releases page, check its hash against `SHA256SUMS.txt`, close 0xenz0-dev (every tab) and run it over the existing install. Setup detects the previous install (same AppId) and updates the app and its companion server together, in place. The update is **not atomic**: Setup checks that nothing is in use before it copies, but a program started in the moment between that check and the copy can still leave a new app next to an old server. Setup detects that mismatch afterwards (see below) and tries to put the saved pair back; if that fails too, use the recovery step below.

**What Setup checks, and refuses.** Before any file changes, Setup refuses (and says what to do; nothing was changed) when:

- `0xenz0-dev-shell.exe` or `gentle-shell-server.exe` in the install folder is in use;
- a read-only check against this fork's own server state folder reports open sessions, or cannot tell (it runs the installed server's `status`, then `list --json` if a server answers; it never starts or stops anything, and it refuses when `GENTLE_SHELL_GPUI_DATA_DIR` is set);
- the current exe pair cannot be saved.

Setup never closes, kills or restarts any program, never restarts Windows and never stops a service. After copying, it checks that both installed exes match the ones built into the installer (SHA-256) and, if not, tries to put the saved pair back, says whether that worked, and exits with a non-zero code. This restore path is implemented, but no test run has exercised it. Setup cannot abort once it has copied, so it still finishes; shortcuts and registry entries are not rolled back.

**What has been tested.** A GitHub-hosted Windows runner installs, upgrades and uninstalls the installer silently with **stand-in executables** (a small program that answers `status` and `list --json`; the real server was never started). It showed: a silent install; refusal with exit code 7, nothing changed and no process ended, while the app or server executable is in use or the stand-in reports an open session; the `PATH` entry restored exactly (existence, type and value); the data folder identical after install, refusals and uninstall; `{app}\previous` holding the old pair byte for byte after an upgrade, and the manual recovery below putting it back. **Not tested:** a real `gentle-shell-server`, the SHA-256 mismatch restore, a silent uninstall while the server runs, an installation on a clean Windows, and the real product build. Treat those as unverified.

**If an update misbehaves.** Before replacing anything Setup keeps the previous exe pair in `{app}\previous` (staged in `previous.new` and rotated through `previous.old`). To go back, close 0xenz0-dev and copy `0xenz0-dev-shell.exe` and `gentle-shell-server.exe` (both together, never one) from `previous` over the files next to them, or run the previous installer again. The finish page says the same.

**Data is preserved.** Conversations, profiles, sign-ins, Engram memory and remote-access settings live outside the install folder (the app's data folder under `%APPDATA%`, Gentle Shell's own homes) and are never read, written or deleted by Setup, update or uninstall. Uninstall removes the program files, the `gsd` PATH entry only if this install added it, and the `previous*` recovery copies.

**Not covered.** No auto-update, no side-by-side versions, no code signing (SmartScreen may warn), no release automation. Back up your data folders and keep the previous installer before replacing your current install.

## Packages and releases

What each release ships, how to build the packages yourself, and how a release is cut. The full release pipeline is in [Development → Releases](development.md#releases).

The app icon (the Gentle Shell pixel rose) lives in `packaging/icons/`. `generate.py` builds it from the `ROSE` art in `crates/app/src/shared/banner.rs`; run `packaging/icons/generate.sh` on macOS after editing and commit the outputs (`AppIcon.icns`, `icon.ico`, PNGs). A bare `cargo run` shows a generic icon in the Dock; the bundled app shows the rose.

Build packages locally:

- macOS: `packaging/macos/bundle.sh aarch64-apple-darwin 0.1.0` → `dist/Gentle Shell.app`, `dist/gentle-shell-gpui-0.1.0-macos-aarch64.zip` and `.dmg` (`x86_64-apple-darwin` for Intel; it cross-compiles from Apple silicon). `GENTLE_BIN=<path>` packages an existing build instead.
- Linux: `packaging/linux/package.sh x86_64-unknown-linux-gnu 0.1.0` → `dist/gentle-shell-gpui-0.1.0-linux-x86_64.tar.gz`.
- Windows: the icon and version info are embedded in the exe by `crates/app/build.rs`; the 0xenz0-dev installer is `packaging/windows/installer.iss` (Inno Setup 6.4+, see [Windows installer (0xenz0-dev)](#windows-installer-0xenz0-dev) for the command line).

Build profiles: `cargo run --release` uses Cargo's default release settings, so local optimized builds stay quick. Packages use `--profile dist` (thin LTO, one codegen unit, stripped): about a third smaller, much slower to build. The scripts and the Release workflow build `dist`.

Workflows: **CI** runs clippy and the tests on macOS, Linux and Windows for pushes to `main` and pull requests (Markdown-only changes skip it). **Release** builds and publishes packages for `v*` tags. **Cache warm** builds the `dist` profile on `main` only when `Cargo.lock`, a `Cargo.toml` or the release workflows change, and saves the dependency cache that tag builds restore (GitHub doesn't let one tag reuse another tag's cache).

The steps below are upstream's. This fork's releases are not made by upstream's Release workflow (removed here) and its binaries must not be published; see the license caveat in [`fork-identity.md`](fork-identity.md).

Cut a release:

1. Run `scripts/credits.sh` (from a full clone) and commit `CREDITS.md` if it changed. Then bump `version` under `[workspace.package]` in the root `Cargo.toml`, run `cargo check` so `Cargo.lock` updates, and commit.
2. Optional dry run: Actions → Release → Run workflow. It builds all four targets and uploads the assets and `SHA256SUMS` as an artifact without publishing.
3. `git tag v0.2.0 && git push origin main v0.2.0`. The Release workflow checks the tag against the workspace version, builds macOS (arm64 and x86_64), Windows and Linux, writes `SHA256SUMS` and publishes the GitHub release with generated notes. A version with `-` (`0.2.0-rc.1`) is a prerelease.

Assets: `gentle-shell-gpui-<v>-macos-aarch64.dmg` / `.zip` and `…-macos-x86_64.dmg` / `.zip` (the same ad-hoc signed `Gentle Shell.app`: the DMG to install by dragging, the zip for the in-app updater), `…-windows-x86_64-setup.exe` (the installer) and `…-windows-x86_64.zip` (the bare exe, for the in-app updater), `…-linux-x86_64.tar.gz` (binary, `.desktop`, icon) and `SHA256SUMS`. The in-app updater relies on these names.

<p align="right"><a href="#top">Back to top ↑</a></p>
