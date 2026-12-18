//! JezoDrive app: a thin native shell around https://jezodrive.duckdns.org.
//!
//! The window starts on a bundled start page (`../src/index.html`) that checks
//! that the site answers and then opens the drive, so every website change is
//! live at once. Native parts: files opened from the operating system,
//! downloads, external links, the offline screen and app updates.
//! Windows code lives in `desktop.rs`; the Android parts are Kotlin
//! (`gen/android/app/src/main/java/org/duckdns/jezodrive/`).

mod i18n;
mod nav;

#[cfg(desktop)]
mod desktop;
#[cfg(desktop)]
mod files;

/// The website. Only its main frame gets `window.JezoNative`.
pub const ORIGIN: &str = "https://jezodrive.duckdns.org";
/// The drive page. Files from the operating system are taken there.
pub const DRIVE_URL: &str = "https://jezodrive.duckdns.org/drive/";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // Desktop plugins first: single-instance must be the first plugin.
    #[cfg(desktop)]
    let builder = desktop::with_plugins(builder);

    builder
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            #[cfg(desktop)]
            desktop::setup(app)?;
            #[cfg(mobile)]
            mobile_setup(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running JezoDrive");
}

/// Android: one window. Files, downloads, insets, printing and the update
/// check are handled in Kotlin (MainActivity.kt, JezoBridge.kt).
#[cfg(mobile)]
fn mobile_setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use tauri::{WebviewUrl, WebviewWindowBuilder};
    let handle = app.handle().clone();
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .on_navigation(move |url| nav::allow(&handle, url))
        .build()?;
    Ok(())
}
