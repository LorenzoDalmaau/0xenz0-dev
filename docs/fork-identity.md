# 0xenz0-dev Shell: identity, isolation and safe rollback

This fork (0xenz0-dev Shell) is based on Gentle Shell GPUI by Gentleman Programming. It must run next to an installed Gentle Shell app without sharing that app's own data, and it must never update itself from upstream's releases. This page records how, what stays shared on purpose, and how changes here may be undone. Specification: BRD-02 v3, issue #21.

## Status by stage

| Stage | Contents | State |
| --- | --- | --- |
| BRD-02.1 | Own data and cache folders, app updater off, updater pointed at this repository, identity guard R1–R3 | Done |
| BRD-02.2 | Executable `0xenz0-dev-shell(.exe)` with its own version info (CompanyName `0xenz0-dev`, ProductName `0xenz0-dev Shell`), window title and menu `0xenz0-dev Shell`, app id `dev.0xenz0.shell`, guard R5 | Done |
| Installer | Windows x64 Inno Setup installer with the fork's own AppId, names, per-user install and in-place upgrade (issue #31; [Windows installer](install.md#windows-installer-0xenz0-dev)) | Implemented; hosted QA with stand-in executables passes (88 checks); real server, product build and clean-Windows install not validated |
| Out of scope | `0xs` command, Linux launcher and macOS bundle (personal use on Windows) | Not planned |

The package is still `gentle-shell-gpui` (`cargo run -p gentle-shell-gpui`, `cargo build -p gentle-shell-gpui`); only the executable is renamed, to `target/<profile>/0xenz0-dev-shell(.exe)`. The Windows installer in `packaging/windows/installer.iss` is the fork's own: AppId `{0CC41F5A-4A0F-426C-AACC-A19FD99CBED9}` (never upstream's `EA8317C7-…`), product name and folder `0xenz0-dev`, per-user install into `%LOCALAPPDATA%\Programs\0xenz0-dev`, output `0xenz0-dev-v<version>-windows-x64-setup.exe`, so it installs and upgrades independently of an installed upstream Gentle Shell. `scripts/check-windows-installer.mjs` guards this (rules W1–W14). The installer ships `NOTICE.txt` with the attribution. **License and redistribution caveat:** the installer and its binaries are for the maintainer's private personal use only; do not publish them or share them with others. The upstream README declares the code MIT, but upstream has no root `LICENSE` file and no copyright line, so the main code's holder and year stay unresolved, and nothing is claimed or invented in this fork. That question is not settled, so no product binary leaves the maintainer's private repository: no public release, no sharing with anyone else, and no copy outside the maintainer's own computers. A binary exists only as a private, short-lived Actions artifact or a private release.

## What is isolated: the desktop app's own files

| What | 0xenz0-dev Shell | Upstream app |
| --- | --- | --- |
| Data folder (`shared/data_dir.rs`): workspaces, app settings (`settings.json`: theme choice, transparency, fonts), keymap, single-instance record (`instance.json`), app themes, generative UI files, toolchain and agent shims (`toolchain/bin`), diagnostics, crash log | `<data dir>/0xenz0-dev-shell` | `<data dir>/gentle-shell-gpui` |
| Cache folder (`features/alerts/sound.rs`, bundled sounds) | `<cache dir>/0xenz0-dev-shell` | `<cache dir>/gentle-shell-gpui` |
| Local session server | `<data dir>/0xenz0-dev-shell/server`, or `server/` inside the app's data override | Standalone server state (on Windows, `%LOCALAPPDATA%/gentle-shell-server`) |
| Updater cache (`app-update.json`) | Not written: the updater and automatic companion downloads are off | Upstream's own |

`<data dir>` is `%APPDATA%` on Windows, `~/Library/Application Support` on macOS and `$XDG_DATA_HOME` or `~/.local/share` on Linux; `<cache dir>` is `%LOCALAPPDATA%`, `~/Library/Caches` and `$XDG_CACHE_HOME` or `~/.cache`.

Because `instance.json` lives in the data folder, each app has its own single instance: launching one never hands the request to the other.

**No migration.** The first launch starts clean: welcome screen, no workspaces, and the toolchain the app installs (Node, Maestro, Java, music, the diagram renderer) is downloaded again into the new folder. The app never reads or writes upstream's folder. To carry settings over, quit both apps and copy the files you want yourself (for example `settings.json`, `workspaces.json`, `keymap.json`) from `<data dir>/gentle-shell-gpui` into `<data dir>/0xenz0-dev-shell`.

## What stays shared on purpose: the Gentle Shell backend

The isolation covers the desktop app only. Agent tabs run the real Gentle Shell, and everything that belongs to it stays shared between both apps, as it should: separating it would break compatibility. Never describe this fork as "fully isolated".

- **Shared to read** (what one app changes, the other sees): Pi's `settings.json` theme, used when the app has no saved choice (`themes::pick_default`), and the user themes in the agent home; `banner.json` and `notifications.json`.
- **Shared to write, always through the backend:** the configuration stores set over RPC (`set_config`: persona, banner, notifications, profiles with pins, models and orchestrator mode); review mode, the background subagent policy and gentle-ai's telemetry consent; sessions (rename, delete), sign-ins and credentials; `gentle-shell upgrade/install/remove`, `gentle-shell mcp add` (Maestro) and Engram.
- **Backend homes:** `~/.gentle-shell/` (config, bin), `~/.gentle-shell-bundle`, `GENTLE_SHELL_HOME`, `PI_CODING_AGENT_DIR` (`~/.pi/agent`), gentle-ai's managed install.
- **Inside a remote backend** (WSL, VM, container): the app's files there keep upstream's paths, `~/.cache/gentle-shell-gpui/<hash>-<name>` (named by content, so versions never mix) and `~/.local/share/gentle-shell-gpui` (Java, Maestro), shared with upstream's app in that backend. Out of BRD-02.1's scope.

Ownership of each of these files is in [`integrations.md`](integrations.md).

## Environment variables (decision D2)

The upstream names are kept for compatibility: `GENTLE_SHELL_GPUI_DATA_DIR`, `GENTLE_SHELL_GPUI_INSTANCE`, `GENTLE_SHELL_GPUI_DIAGNOSTICS`, `GENTLE_SHELL_GPUI_WAYLAND`.

**Risk:** they are read by both apps. `GENTLE_SHELL_GPUI_DATA_DIR` replaces the data folder entirely, so pointing it at upstream's folder (or setting it system-wide) makes both apps share data and the single instance again. Set it only per launch, to an empty folder, as in [Isolated testing](development.md#isolated-testing). `GENTLE_SHELL_GPUI_INSTANCE` only reaches the agents each app starts, so it does not cross between apps.

## The app updater is off (decision D5)

`crates/app/src/features/app_update/mod.rs` declares `pub const ENABLED: bool = false;`. With it:

- startup does not check for releases and does not run `remove_leftovers` (which deletes `<running exe>.old`, a file that could belong to another install while both share the executable name);
- `check`, `install` and `skip` return without doing anything: no network request, no file written;
- the title-bar badge never shows; Configuration → App shows "Updates are turned off in this build." instead of the "Check for updates" button.

The release URLs (`RELEASES_URL`, the `releases/latest` API) and the User-Agent point at `LorenzoDalmaau/0xenz0-dev`, so even a switched-on updater would never reach upstream. The binary and asset names inside the disabled updater keep upstream's `gentle-shell-gpui` (and its tests); they only matter once this fork publishes its own releases.

The tests in `app_update/mod.rs` (`disabled_tests`) fail if any gate is removed: startup keeps a `.old` file in a temporary folder and stays idle, a manual check stays idle, and install and skip change nothing even with an update offered. The skip test runs in a child process with its own temporary `GENTLE_SHELL_GPUI_DATA_DIR` and checks that `app-update.json` there is left byte for byte, so a missing gate fails without writing the user's data. `shared/data_dir.rs` and `features/alerts/sound.rs` test the effective folders (on Windows, against `%APPDATA%` and `%LOCALAPPDATA%`); rule R3 stays as the quick literal check. The updater may only be turned on by a pull request that brings this fork's own release pipeline and changes rule R2 in the same commit.

The Configuration → Updates changelog card for the desktop app (`settings/services/changelog.rs`) still reads upstream's release notes; it downloads nothing that runs. It is left for BRD-02.3.

## Identity guard (decision D7)

`scripts/check-identity.mjs` runs in CI as its own job, **Identity Quality Gates** (`.github/workflows/ci.yml`), together with its tests (`node --test scripts/check-identity.test.mjs`). Locally:

```bash
node scripts/check-identity.mjs
node --test scripts/check-identity.test.mjs
```

| Rule | Fails when | Added in |
| --- | --- | --- |
| R1 | `Gentleman-Programming/gentle-shell-gpui` appears anywhere under `crates/app/src/features/app_update/` | BRD-02.1 |
| R2 | `app_update/mod.rs` lacks `pub const ENABLED: bool = false;`, or anything in the updater sets `ENABLED: bool = true` | BRD-02.1 |
| R3 | `shared/data_dir.rs` or `features/alerts/sound.rs` use `"gentle-shell-gpui"`, lack `"0xenz0-dev-shell"`, or are missing | BRD-02.1 |
| R5 | `crates/app/Cargo.toml`'s `[[bin]]` is not `0xenz0-dev-shell`, or `app/mod.rs` uses `dev.gentle-shell.gpui` or lacks `app_id: Some("dev.0xenz0.shell"` | BRD-02.2 |

Each new rule lands in the same commit as the change it protects. Exceptions go in `scripts/identity.allow.json` (`{path, rule, reason}`); the updater folder can never be exempted (the path is fixed in the script and such an entry fails the check). Upstream links outside these files (`upstream-sync.yml`, About's attribution, the frozen `launcher-v1.desktop`) are not checked by R1–R3.

**Owner step:** after the first green run of `Identity Quality Gates` on a pull request, add it as a required status check to the `main` and `develop` ruleset. Until then the guard reports but does not block merges, and the rollback protection below depends on following the process.

## Safe rollback

BRD-02.1 is three commits:

| Commit | Contents | May be reverted? |
| --- | --- | --- |
| Updater kill switch | `ENABLED = false`, fork URLs, guard R1/R2, its tests, the CI job, the "updates turned off" line | **Never** |
| Own folders | Data and cache folders, guard R3 | **Never** by revert |
| Documentation | This page and the path updates in `docs/` | Yes |

- **Never revert the BRD-02.1 pull request as a whole**, nor the kill-switch commit: that would point the updater back at upstream's releases and let an upstream build replace this app.
- **Never undo the folder change with a revert:** it would make this app share data and the single instance with an installed upstream app. If a folder must change, do it in a forward pull request to another folder of this fork, updating R3 in the same commit.
- A revert of the kill-switch commit removes the `Identity Quality Gates` job: with the check required, such a pull request never reports it and cannot merge without changing the ruleset, which only the owner can do.
- A revert of the folder commit removes rule R3 together with the change it protects, so the guard cannot catch it by itself: reviewers must reject any revert that touches `scripts/check-identity.mjs` or this page's protected files.
- Undoing BRD-02.1 never touches upstream's data: this app never writes it. Its own `<data dir>/0xenz0-dev-shell` folder is left behind and may be deleted by hand.

## Visual identity (BRD-03, issue #22)

Same layout, fonts and behavior as upstream; only colors and art change. Each piece is one place to check on an upstream sync:

| What | Where | Upstream original |
| --- | --- | --- |
| Theme **Cyber Nexus Dark** (solid; background `#080808`, primary `#00E5FF`, secondary `#FF2DB2`), the default when nothing is chosen | `crates/app/themes/Cyber-Nexus-Dark.json`, `EMBEDDED` and `DEFAULT_THEME` in `shared/themes.rs` | `Gentleman-Cute` default; every upstream theme stays selectable |
| Startup banner: provisional pixel "0x" mark and "0xenz0-dev SHELL" wordmark; same bloom, pen and float animation | `ROSE`, `ROSE_SHADE`, `TEXT_LOGO` in `shared/banner.rs` (art data only) | Braille rose and "Gentle Shell" |
| Welcome finale: pixel sparks and bits instead of lips and hearts, "Ready_" instead of "Sexyyyy" | `features/welcome/finale.rs` | Lips, hearts, "Sexyyyy" |
| Startup entrance on every cold start: once setup is done, each new process replays the welcome finale over the restored workspace, then dissolves into it (Esc skips it). Not on new tabs, project switches or a second launch handed to the running instance | `features/welcome/splash.rs`, `Overlay::Splash` and `open_splash` in `features/workspace/` | The finale only plays after the first-run welcome |
| Adaptive brand colors: the "0x" mark, wordmark, its shadow, sparks, bits, glow, progress bar and "Ready_" read the active theme's tokens (mark: `accent`, or `info`/`warning`/`success` for the `banner.json` color; wordmark: `fg`; shadow: between `fg` and `screen`; sparks: the heading token), in every theme and repainted on theme change | `Palette::mark` and `theme_colors` in `shared/banner.rs`, `spark` in `features/welcome/finale.rs` | Fixed RGB palettes, theme colors only in solid themes |
| Welcome titles: "Welcome to 0xenz0-dev Shell" (en, es) | `onboarding.hero.welcome_title`, `welcome.heading.welcome_title` | "Welcome to Gentle Shell" |
| Provisional Windows icon (pixel "0x") | `packaging/icons/0xenz0-dev-shell.ico`, generated by `packaging/icons/0xenz0-dev-shell.py`; embedded by `crates/app/build.rs` | `packaging/icons/icon.ico` (kept, unused on Windows) |
| Brand labels: the app is "0xenz0-dev Shell"; the backend and its tools read "0xenzo Shell", "0xenzo Tower", "0xenzo AI", "0xenzo Desktop"; the agent persona hints say "the agent" | values in `crates/core/locales/*.json`, a few literals in `crates/app/src` (`settings/`, `explorer/`, `session/rpc.rs`, `profiles/`, `platform/`) and `themes::display_name` (upstream themes shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy; their stored names are unchanged) | "Gentle Shell", "Gentle Tower", "Gentle AI", "Gentle Desktop", "el Gentleman" |

The theme keeps upstream's precedence: a theme saved in this app's settings wins, then Pi's `settings.json` theme, then Cyber Nexus Dark. If Pi has a theme set, pick Cyber Nexus Dark once in Configuration › Appearance. The sidebar and surface colors are derived by `ui::Palette` from the theme's roles (close to `#0F0F10` and `#151516`, slightly tinted by the primary), as for every theme. Linux and macOS still use upstream's PNG/ICNS icon.

Commands (`/gentle:*`), binaries and packages (`gentle-shell`, `gentle-ai`…), paths, URLs, action names and the text the backend prints keep their real values. [`branding-inventory.md`](branding-inventory.md) lists every reference left and why.

## Syncing with upstream

Upstream merges (`upstream-sync.yml`, `upstream-main`) can bring back upstream's identity. After each one, before merging into `develop`:

1. Run `node scripts/check-identity.mjs`; resolve any failure in favor of this fork's values, never by adding an allow-list entry for the updater.
2. Search the merge for new app-owned paths that bypass `shared/data_dir.rs` (`dirs::data_dir()`, `dirs::cache_dir()` joined with `"gentle-shell-gpui"`) and new update or download sources for the app itself.
3. Keep `ENABLED = false`.

The points where this fork diverges from upstream on purpose are the files named in the guard rules and in this page.
