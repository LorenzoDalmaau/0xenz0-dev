//! The app's own folder: `<data dir>/0xenz0-dev-shell/` (workspaces,
//! settings, the single-instance record, the toolchain it installs). It is
//! not upstream's `gentle-shell-gpui`, so this fork and Gentle Shell's app run
//! side by side; `scripts/check-identity.mjs` (R3) keeps it so.
//!
//! `GENTLE_SHELL_GPUI_DATA_DIR` replaces it. A build started with it is a
//! separate app next to the installed one (its own window, workspaces and
//! settings) while Gentle Shell, its homes and sign-ins stay the real ones,
//! which is how a pull request is tried without setting providers up again
//! (docs/development.md, Isolated testing).

use std::path::PathBuf;

const OVERRIDE: &str = "GENTLE_SHELL_GPUI_DATA_DIR";

/// Whether this build runs as an isolated copy (`GENTLE_SHELL_GPUI_DATA_DIR`).
pub fn overridden() -> bool {
    std::env::var_os(OVERRIDE).is_some_and(|dir| !dir.is_empty())
}

/// The app's folder; `None` when the system has no data directory.
pub fn app() -> Option<PathBuf> {
    match std::env::var_os(OVERRIDE) {
        Some(dir) if !dir.is_empty() => Some(PathBuf::from(dir)),
        _ => default_app(),
    }
}

/// The app's folder without the override.
fn default_app() -> Option<PathBuf> {
    dirs::data_dir().map(|dir| dir.join("0xenz0-dev-shell"))
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_default_folder_is_the_forks_own() {
        let dir = super::default_app().unwrap();
        assert_eq!(dir.file_name().unwrap(), "0xenz0-dev-shell");
        // Windows: the roaming AppData the system reports, not a folder of ours.
        #[cfg(windows)]
        assert_eq!(
            dir,
            std::path::PathBuf::from(std::env::var_os("APPDATA").unwrap()).join("0xenz0-dev-shell")
        );
    }
}
