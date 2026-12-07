# Remaining Gentle/Gentleman references (branding audit, issue #22)

Every user-facing brand label says 0xenzo (backend tools: 0xenzo Shell, 0xenzo Tower, 0xenzo AI, 0xenzo Desktop) or 0xenz0-dev Shell (this app). What is left below is kept on purpose. Categories: **ID** internal identifier, **ATTR** attribution/credit/license, **REAL** real technical value (binary, package, command, path, URL, protocol text the backend prints or expects).

## Interface catalogs (`crates/core/locales/en.json`, same lines in `es.json`)

| Line | Key | Kept text | Category |
| --- | --- | --- | --- |
| 146 | `settings.appearance.theme.import_placeholder` | `/name.gentletheme` | REAL: theme file extension |
| 178 | `settings.general.status.doctor_hint` | `/gentle:doctor` | REAL: slash command the backend runs |
| 181 | `settings.general.telemetry.note` | `gentle-ai` | REAL: binary or package name |
| 182 | `settings.general.telemetry.docs` | `gentle-ai` | REAL: binary or package name |
| 188 | `settings.general.telemetry.binary_missing` | `gentle-ai` | REAL: binary or package name |
| 189 | `settings.general.telemetry.timeout` | `gentle-ai` | REAL: binary or package name |
| 190 | `settings.general.telemetry.timeout_write` | `gentle-ai` | REAL: binary or package name |
| 191 | `settings.general.telemetry.command_failed` | `gentle-ai` | REAL: binary or package name |
| 192 | `settings.general.telemetry.output_invalid` | `gentle-ai` | REAL: binary or package name |
| 193 | `settings.general.telemetry.policy_unsupported` | `gentle-ai` | REAL: binary or package name |
| 204 | `settings.general.runs_on.note_default_found` | `gentle-shell` | REAL: binary or package name |
| 205 | `settings.general.runs_on.note_found` | `gentle-shell` | REAL: binary or package name |
| 206 | `settings.general.runs_on.note_default_missing` | `gentle-shell` | REAL: binary or package name |
| 207 | `settings.general.runs_on.note_missing` | `gentle-shell` | REAL: binary or package name |
| 210 | `settings.general.runs_on.missing_prefix` | `gentle-shell` | REAL: binary or package name |
| 288 | `settings.notifications.note` | `/gentle:customize` | REAL: slash command the backend runs |
| 323 | `settings.integrations.music.section` | `gentle-stream` | REAL: binary or package name |
| 324 | `settings.integrations.music.description` | `/gentle:music` | REAL: slash command the backend runs |
| 325 | `settings.integrations.music.unsupported` | `gentle-stream` | REAL: binary or package name |
| 326 | `settings.integrations.music.looking` | `gentle-stream` | REAL: binary or package name |
| 335 | `settings.integrations.music.install` | `gentle-stream` | REAL: binary or package name |
| 355 | `settings.integrations.tower.enabled` | `/gentle:tower` | REAL: slash command the backend runs |
| 416 | `settings.nav.integrations.music.description` | `gentle-stream` | REAL: binary or package name |
| 479 | `settings.devices.agents_hint` | `gentle-device` | REAL: binary or package name |
| 493 | `settings.devices.browser.description` | `gentle-browser` | REAL: binary or package name |
| 519 | `settings.agents.background.hint` | `/gentle:background-subagents` | REAL: slash command the backend runs |
| 536 | `settings.agents.agent_ui.hint_off` | `gentle_ui` | REAL: name of the agent tool |
| 620 | `settings.updates.shell.what_it_does` | `gentle-shell` | REAL: binary or package name |
| 622 | `settings.updates.main.what_it_does` | `gentle-shell` | REAL: binary or package name |
| 633 | `settings.updates.result.remove_old` | `gentle-pi` | REAL: binary or package name |
| 806 | `session.view.could_not_start` | `gentle-shell` | REAL: binary or package name |
| 829 | `session.view.starting` | `gentle-shell` | REAL: binary or package name |
| 831 | `session.view.stopped` | `gentle-shell` | REAL: binary or package name |
| 2073 | `music.subtitle` | `gentle-stream` | REAL: binary or package name |
| 2362 | `profiles.footer.publish_tip` | `.pi/gentle-ai/profile.json` | REAL: binary or package name |
| 2369 | `profiles.header.hint` | `/gentle:profiles.` | REAL: slash command the backend runs |
| 2375 | `profiles.import.not_an_export_suffix` | `gentle-pi.agent_model_profile` | REAL: binary or package name |
| 2425 | `profiles.publish.command_prefix` | `/gentle:profiles` | REAL: slash command the backend runs |
| 2431 | `profiles.publish.sent_prefix` | `/gentle:profiles` | REAL: slash command the backend runs |
| 2484 | `profiles.session.clear_sent` | `/gentle:profiles` | REAL: slash command the backend runs |
| 2488 | `profiles.session.not_cleared` | `/gentle:profiles` | REAL: slash command the backend runs |
| 2594 | `setup.check.gentle_shell.summary` | `gentle-pi` | REAL: binary or package name |
| 2603 | `setup.managed.node` | `gentle-ai` | REAL: binary or package name |
| 2604 | `setup.managed.go` | `gentle-ai` | REAL: binary or package name |
| 2607 | `setup.install.no_second_copy` | `gentle-pi` | REAL: binary or package name |
| 2692 | `setup.shell.missing` | `gentle-shell` | REAL: binary or package name |
| 2693 | `setup.shell.no_pi` | `gentle-shell` | REAL: binary or package name |
| 2696 | `setup.shell.needs_go_prefix` | `gentle-pi` | REAL: binary or package name |
| 2700 | `setup.shell.npm_installing` | `gentle-pi` | REAL: binary or package name |
| 2701 | `setup.shell.installed_off_path` | `gentle-pi`, `gentle-shell` | REAL: binary or package name |
| 2702 | `setup.shell.at` | `gentle-shell` | REAL: binary or package name |
| 2706 | `setup.shell.upgrade_failed` | `gentle-shell` | REAL: binary or package name |
| 2714 | `setup.setup.stale_gentle_pi` | `gentle-pi` | REAL: binary or package name |
| 2715 | `setup.setup.now_pins` | `gentle-pi` | REAL: binary or package name |
| 2718 | `setup.setup.running` | `gentle-shell` | REAL: binary or package name |
| 2729 | `setup.remote.windows_shell` | `gentle-shell` | REAL: binary or package name |
| 2730 | `setup.remote.shell_missing` | `gentle-shell` | REAL: binary or package name |
| 2743 | `setup.music.and_stream` | `gentle-stream` | REAL: binary or package name |
| 2746 | `setup.music.no_player_remote` | `gentle-stream` | REAL: binary or package name |
| 2747 | `setup.music.no_player_local` | `gentle-stream` | REAL: binary or package name |
| 2749 | `setup.music.unsupported` | `gentle-stream` | REAL: binary or package name |
| 2750 | `setup.music.install_first` | `gentle-stream` | REAL: binary or package name |
| 2756 | `setup.maestro.shell_didnt_start` | `gentle-shell` | REAL: binary or package name |
| 2758 | `setup.maestro.disconnecting` | `gentle-shell` | REAL: binary or package name |
| 2767 | `setup.maestro.added_not_in_home` | `gentle-shell` | REAL: binary or package name |
| 2768 | `setup.maestro.added_not_in_prefix` | `gentle-shell` | REAL: binary or package name |
| 2854 | `docs.error.install_fallback` | `gentle-shell` | REAL: binary or package name |
| 3010 | `session.state.desktop.missing_extension` | `gentle-pi` | REAL: binary or package name |
| 3012 | `session.state.desktop.not_handled_suffix` | `gentle-pi` | REAL: binary or package name |
| 3056 | `updates.status.channel_managed` | `gentle-ai` | REAL: binary or package name |
| 3061 | `updates.status.updated_by_gentle_ai` | `gentle-ai` | REAL: binary or package name |
| 3080 | `app_update.error.translocated` | `Gentle` | REAL: macOS bundle name (macOS packaging is upstream's) |
| 3111 | `app_update.error.no_macos_binary` | `Contents/MacOS/gentle-shell-gpui` | REAL: binary or package name |

## Rust code (production, not tests)

| File:line | Kept text | Category |
| --- | --- | --- |
| `crates/app/build.rs:63` | `VALUE "FileDescription", "0xenz0-dev Shell (based on Gentle Shell GPUI)"` | ATTR: exe description credits the original project |
| `crates/app/src/app/mod.rs:212` | `.expect("failed to open the Gentle Shell window");` | ID: panic message, never drawn |
| `crates/app/src/features/screen/macos.rs:124` | `_ => Err("macOS gave no picture: allow Gentle Shell in System Settings › Privacy & Security › Screen & System ` | REAL: macOS lists the upstream bundle name in System Settings |
| `crates/app/src/features/screen/macos.rs:154` | `Err("allow Gentle Shell in System Settings › Privacy & Security › Accessibility, then try again".into())` | REAL: macOS lists the upstream bundle name in System Settings |
| `crates/app/src/features/settings/music.rs:218` | `cx.open_url("https://github.com/Gentleman-Programming/gentle-stream")` | REAL: gentle-stream URL |
| `crates/app/src/features/settings/pages/about.rs:19` | `const REPOSITORY: &str = "https://github.com/Gentleman-Programming/gentle-shell-gpui";` | ATTR: upstream repository, issues, license and scene license links |
| `crates/app/src/features/settings/pages/about.rs:20` | `const ISSUES: &str = "https://github.com/Gentleman-Programming/gentle-shell-gpui/issues";` | ATTR: upstream repository, issues, license and scene license links |
| `crates/app/src/features/settings/pages/about.rs:22` | `const LICENSE: &str = "https://github.com/Gentleman-Programming/gentle-shell-gpui#license";` | ATTR: upstream repository, issues, license and scene license links |
| `crates/app/src/features/settings/pages/about.rs:25` | `const SCENES_LICENSE: &str = "https://github.com/Gentleman-Programming/gentle-shell-gpui/blob/main/crates/app/` | ATTR: upstream repository, issues, license and scene license links |
| `crates/app/src/features/settings/pages/about.rs:28` | `"https://github.com/Gentleman-Programming/gentle-shell-gpui/blob/main/Cargo.lock";` | ATTR: upstream repository, issues, license and scene license links |
| `crates/app/src/features/settings/services/changelog.rs:38` | `Self::Desktop => "Gentleman-Programming/gentle-shell-gpui",` | REAL: GitHub repositories the release notes come from |
| `crates/app/src/features/settings/services/changelog.rs:39` | `Self::Shell => "Gentleman-Programming/gentle-shell",` | REAL: GitHub repositories the release notes come from |
| `crates/app/src/features/settings/services/changelog.rs:41` | `Self::Engram => "Gentleman-Programming/engram",` | REAL: GitHub repositories the release notes come from |
| `crates/app/src/features/settings/telemetry.rs:23` | `const DOCS: &str = "https://github.com/Gentleman-Programming/gentle-ai/blob/main/docs/telemetry.md";` | REAL: gentle-ai docs URL |
| `crates/app/src/features/setup/fetch.rs:19` | `"https://api.github.com/repos/Gentleman-Programming/engram/releases/latest";` | REAL: Engram releases URL |
| `crates/app/src/features/setup/music.rs:20` | `const ARCHIVE: &str = "https://github.com/Gentleman-Programming/gentle-stream/archive/af48631627ee20a0f9baa4d5` | REAL: gentle-stream URL |
| `crates/app/src/features/updates/engram.rs:36` | `"https://github.com/Gentleman-Programming/engram/releases/tag/v{latest}"` | REAL: Engram release URL |
| `crates/app/src/platform/desktop_entry/mod.rs:14` | `const MARKER: &str = "# Gentle Shell launcher: ";` | ID: marker written into the Linux launcher file to recognize it |
| `crates/app/src/shared/themes.rs:27` | `"Gentle" => "0xenzo",` | ID: theme identifiers stored in settings and Pi settings.json (shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy) |
| `crates/app/src/shared/themes.rs:28` | `"Gentleman-Cute" => "0xenzo-Cute",` | ID: theme identifiers stored in settings and Pi settings.json (shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy) |
| `crates/app/src/shared/themes.rs:29` | `"Gentleman-Sexy" => "0xenzo-Sexy",` | ID: theme identifiers stored in settings and Pi settings.json (shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy) |
| `crates/app/src/shared/themes.rs:37` | `include_str!("../../themes/Gentleman-Cute.json"),` | ID: theme identifiers stored in settings and Pi settings.json (shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy) |
| `crates/app/src/shared/themes.rs:38` | `include_str!("../../themes/Gentleman-Sexy.json"),` | ID: theme identifiers stored in settings and Pi settings.json (shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy) |
| `crates/app/src/shared/themes.rs:39` | `include_str!("../../themes/Gentle.json"),` | ID: theme identifiers stored in settings and Pi settings.json (shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy) |
| `crates/app/src/shared/themes.rs:337` | `"Gentleman-Cute" => [` | ID: theme identifiers stored in settings and Pi settings.json (shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy) |
| `crates/app/src/shared/themes.rs:341` | `"Gentleman-Sexy" => [` | ID: theme identifiers stored in settings and Pi settings.json (shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy) |
| `crates/app/src/shared/themes.rs:345` | `"Gentle" => [` | ID: theme identifiers stored in settings and Pi settings.json (shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy) |
| `crates/app/src/shared/themes.rs:543` | `parse_pi_theme(text, Source::Gentle, None).expect("embedded Gentle theme parses")` | ID: theme identifiers stored in settings and Pi settings.json (shown as 0xenzo, 0xenzo-Cute, 0xenzo-Sexy) |
| `crates/core/src/design_board.rs:342` | `r#"<text x="{MARGIN}" y="34" {title}>Gentle Shell Desktop · design tokens</text>"#` | ID: title of the generated docs/design-tokens.svg, not in the app |
| `crates/core/src/genui/apps.rs:562` | `"description": "Agent-written HTML shown in the Gentle Shell app",` | ID: schema text sent to the model, not drawn |
| `crates/core/src/tower.rs:15` | `const TEXT_READY: &str = "Gentle Tower: ";` | REAL: line gentle-shell tower prints; parsed to find the URL |
| `crates/core/src/tower.rs:73` | `"https://codeload.github.com/Gentleman-Programming/gentle-shell/tar.gz/{}",` | REAL: gentle-shell source archive URL |
| `crates/core/src/transcript.rs:742` | `const AGENT_WAKE: &str = "[System-generated Gentle Agents notification, not written by the user] Subagent outp` | REAL: text the backend injects; matched to hide it |
| `crates/core/src/version.rs:40` | `"https://github.com/Gentleman-Programming/gentle-shell/releases/tag/v{latest}"` | REAL: gentle-shell release URL |

Not listed: comments, tests, the `gentle-core` / `gentle-shell-gpui` crate names, `GentleWorkspace`-style key contexts and `GENTLE_*` environment variables (all **ID**), and `CREDITS.md` / `LICENSE` (**ATTR**). Release notes in Updates › What's new are downloaded from upstream GitHub and shown as published (**ATTR/REAL**).
