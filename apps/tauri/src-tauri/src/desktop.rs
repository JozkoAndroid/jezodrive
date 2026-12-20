//! Windows (and, for local testing, Linux): windows, single instance,
//! JezoNative over Tauri IPC, the offline screen and app updates.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};

use tauri::webview::{NewWindowFeatures, NewWindowResponse};
use tauri::{App, AppHandle, Manager, Runtime, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
#[cfg(windows)]
use tauri_plugin_dialog::MessageDialogButtons;
use url::Url;

use crate::files;
use crate::nav::{self, Nav};

static WINDOW_COUNTER: AtomicU32 = AtomicU32::new(0);

/// The bundled start page, which also is the offline screen (`?offline=1`).
#[cfg(any(windows, target_os = "android"))]
const LOCAL_BASE: &str = "http://tauri.localhost/";
#[cfg(not(any(windows, target_os = "android")))]
const LOCAL_BASE: &str = "tauri://localhost/";

pub fn with_plugins(builder: tauri::Builder<Wry>) -> tauri::Builder<Wry> {
    let builder = builder
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            // A second start (Explorer "Open", or several files at once):
            // take its files and bring the running app to the front.
            let problems = files::accept_args(app, argv.into_iter().skip(1), Some(&PathBuf::from(cwd)));
            show_problems(app, problems);
            if let Some(window) = main_window(app) {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(files::Pending::default());
    #[cfg(debug_assertions)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        files::jezo_take_file,
        files::jezo_file_chunk,
        files::jezo_save_begin,
        files::jezo_save_chunk,
        files::jezo_save_end,
        files::jezo_open_external,
        jezo_selftest_report,
    ]);
    #[cfg(not(debug_assertions))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        files::jezo_take_file,
        files::jezo_file_chunk,
        files::jezo_save_begin,
        files::jezo_save_chunk,
        files::jezo_save_end,
        files::jezo_open_external,
    ]);
    builder
}

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let handle = app.handle().clone();
    main_window(&handle).ok_or("could not open the JezoDrive window")?;

    let problems = files::accept_args(&handle, std::env::args().skip(1), std::env::current_dir().ok().as_deref());
    show_problems(&handle, problems);

    #[cfg(windows)]
    tauri::async_runtime::spawn(update_loop(handle.clone()));
    Ok(())
}

/// The main window; opened again (start page, then the drive) if the user closed
/// it while other JezoDrive windows stayed open.
pub fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    if let Some(window) = app.get_webview_window("main") {
        return Some(window);
    }
    let window = window_builder(app, "main", WebviewUrl::App("index.html".into()))
        .inner_size(1280.0, 820.0)
        .min_inner_size(380.0, 480.0)
        .center()
        .build()
        .map_err(|err| eprintln!("JezoDrive: could not open the window: {err}"))
        .ok()?;
    watch_failed_loads(&window);
    Some(window)
}

fn show_problems<R: Runtime>(app: &AppHandle<R>, problems: Vec<String>) {
    if problems.is_empty() {
        return;
    }
    app.dialog()
        .message(problems.join("\n\n"))
        .title("JezoDrive")
        .kind(MessageDialogKind::Warning)
        .show(|_| {});
}

fn bridge_script(version: &str) -> String {
    // The contract knows 'windows' and 'android'; Linux builds exist only for local tests.
    let platform = if cfg!(windows) { "windows" } else { std::env::consts::OS };
    include_str!("bridge-desktop.js")
        .replace("__JEZO_VERSION__", version)
        .replace("__JEZO_PLATFORM__", platform)
}

/// All app windows share this: bridge, navigation policy, window.open handling, title.
fn window_builder<'a>(app: &'a AppHandle, label: &'a str, url: WebviewUrl) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    let version = app.package_info().version.to_string();
    let nav_app = app.clone();
    let new_window_app = app.clone();
    let own_label = label.to_string();
    let mut builder = WebviewWindowBuilder::new(app, label, url)
        .title("JezoDrive")
        .background_color(background())
        .initialization_script(bridge_script(&version))
        // Tauri's own file-drop handler replaces WebView2's: on Windows no
        // drag and drop then reaches the page (moving files into folders,
        // dropping files to upload). The page handles both itself.
        .disable_drag_drop_handler()
        .on_navigation(move |url| {
            let allowed = nav::allow(&nav_app, url);
            if !allowed && own_label != "main" {
                close_if_blank(&nav_app, &own_label);
            }
            // One drive: the logo in a document window brings the main window forward.
            if allowed && own_label != "main" && nav::is_home(url) && go_home(&nav_app, &own_label, url) {
                return false;
            }
            allowed
        })
        .on_new_window(move |url, features| new_window(&new_window_app, url, features))
        .on_document_title_changed(|window, title| {
            let title = title.trim();
            let _ = window.set_title(if title.is_empty() { "JezoDrive" } else { title });
        });
    if cfg!(debug_assertions) && std::env::var_os("JEZODRIVE_SELFTEST").is_some() {
        if std::env::var("JEZODRIVE_SELFTEST").as_deref() == Ok("wait") {
            builder = builder.initialization_script("window.__JEZO_SELFTEST_WAIT__ = true;");
        }
        builder = builder.initialization_script(include_str!("selftest.js"));
    }
    builder
}

/// window.open: JezoDrive pages open in a new app window (like a browser tab),
/// everything else in the system browser.
fn new_window(app: &AppHandle, url: Url, features: NewWindowFeatures) -> NewWindowResponse<Wry> {
    match nav::classify(&url) {
        Nav::External => {
            nav::open_external(app, &url);
            NewWindowResponse::Deny
        }
        Nav::Deny => NewWindowResponse::Deny,
        Nav::Allow => {
            let label = format!("tab{}", WINDOW_COUNTER.fetch_add(1, Ordering::Relaxed) + 1);
            let blank: Url = "about:blank".parse().expect("about:blank");
            let built = window_builder(app, &label, WebviewUrl::External(blank))
                .inner_size(1180.0, 800.0)
                .min_inner_size(380.0, 480.0)
                .window_features(features)
                .focused(true)
                .build();
            match built {
                Ok(window) => {
                    watch_failed_loads(&window);
                    NewWindowResponse::Create { window }
                }
                Err(err) => {
                    eprintln!("JezoDrive: could not open a window: {err}");
                    NewWindowResponse::Deny
                }
            }
        }
    }
}

/// Shows the drive in the main window instead of a second one. The calling
/// window keeps its document (or closes if it was opened only for the drive).
/// A closed main window opens again (start page, then the drive).
fn go_home(app: &AppHandle, from: &str, url: &Url) -> bool {
    let app = app.clone();
    let url = url.clone();
    let from = from.to_string();
    // Windows are made and moved off this callback: it runs on the UI thread.
    tauri::async_runtime::spawn(async move {
        let existing = app.get_webview_window("main");
        let fresh = existing.is_none();
        if let Some(main) = existing.or_else(|| main_window(&app)) {
            let on_drive = main
                .url()
                .map(|u| nav::classify(&u) == Nav::Allow && u.path().starts_with("/drive"))
                .unwrap_or(false);
            if !fresh && !on_drive {
                let _ = main.navigate(url);
            }
            let _ = main.unminimize();
            let _ = main.show();
            let _ = main.set_focus();
        }
        if let Some(window) = app.get_webview_window(&from) {
            if window.url().map(|u| u.as_str() == "about:blank").unwrap_or(false) {
                let _ = window.close();
            }
        }
    });
    true
}

/// A tab window whose first page was an outside link stays empty: close it.
fn close_if_blank(app: &AppHandle, label: &str) {
    let app = app.clone();
    let label = label.to_string();
    tauri::async_runtime::spawn(async move {
        if let Some(window) = app.get_webview_window(&label) {
            if window.url().map(|u| u.as_str() == "about:blank").unwrap_or(false) {
                let _ = window.close();
            }
        }
    });
}

fn offline_url(failed: &str) -> Option<Url> {
    let mut url = Url::parse(LOCAL_BASE).ok()?.join("index.html").ok()?;
    url.query_pairs_mut().append_pair("offline", "1").append_pair("next", failed);
    Some(url)
}

/// Shows the offline screen instead of the WebView's own error page when a
/// JezoDrive page cannot load (no network, server down: 502/503/504).
#[cfg(windows)]
fn watch_failed_loads(window: &WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use webview2_com::NavigationCompletedEventHandler;
    use windows::core::{Interface, PWSTR};

    let target = window.clone();
    let _ = window.with_webview(move |platform| unsafe {
        let Ok(core) = platform.controller().CoreWebView2() else { return };
        let handler = NavigationCompletedEventHandler::create(Box::new(move |sender, args| {
            let (Some(sender), Some(args)) = (sender, args) else { return Ok(()) };
            let mut success = windows::core::BOOL::default();
            args.IsSuccess(&mut success)?;
            if success.as_bool() {
                return Ok(());
            }
            let mut status = COREWEBVIEW2_WEB_ERROR_STATUS::default();
            args.WebErrorStatus(&mut status)?;
            let mut http_status = 0i32;
            if let Ok(args2) = args.cast::<ICoreWebView2NavigationCompletedEventArgs2>() {
                let _ = args2.HttpStatusCode(&mut http_status);
            }
            let offline = matches!(
                status,
                COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE
                    | COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT
                    | COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED
                    | COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET
                    | COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED
                    | COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT
                    | COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED
            ) || matches!(http_status, 502..=504);
            if !offline {
                return Ok(());
            }
            let mut source = PWSTR::null();
            sender.Source(&mut source)?;
            let failed = webview2_com::take_pwstr(source);
            if !failed.starts_with(crate::ORIGIN) {
                return Ok(());
            }
            if let Some(url) = offline_url(&failed) {
                let window = target.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = window.navigate(url);
                });
            }
            Ok(())
        }));
        let mut token = 0i64;
        let _ = core.add_NavigationCompleted(&handler, &mut token);
    });
}

#[cfg(not(windows))]
fn watch_failed_loads(_window: &WebviewWindow) {
    // Linux is only used for local testing; WebKitGTK shows its own error page.
    let _ = offline_url;
}

/// Window background before the first page paints, so dark mode does not flash white.
fn background() -> tauri::window::Color {
    if prefers_dark() {
        tauri::window::Color(0x12, 0x10, 0x0c, 0xff)
    } else {
        tauri::window::Color(0xfb, 0xfa, 0xf5, 0xff)
    }
}

#[cfg(windows)]
fn prefers_dark() -> bool {
    use windows::core::w;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let mut value: u32 = 1;
    let mut size = std::mem::size_of::<u32>() as u32;
    let result = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
            w!("AppsUseLightTheme"),
            RRF_RT_REG_DWORD,
            None,
            Some(&mut value as *mut u32 as *mut _),
            Some(&mut size),
        )
    };
    result.is_ok() && value == 0
}

#[cfg(not(windows))]
fn prefers_dark() -> bool {
    false
}

/// Public key for update signatures. Set at build time by the release
/// workflow (repository secret or variable TAURI_UPDATER_PUBKEY).
#[cfg(windows)]
const UPDATER_PUBKEY: Option<&str> = option_env!("TAURI_UPDATER_PUBKEY");

/// Checks GitHub Releases on start and every 6 hours. A ready update is
/// downloaded first, then the user decides when to restart.
#[cfg(windows)]
async fn update_loop(app: AppHandle) {
    use std::time::Duration;
    let Some(pubkey) = UPDATER_PUBKEY.map(str::trim).filter(|k| !k.is_empty()) else {
        eprintln!("JezoDrive: built without an update key, so updates are off");
        return;
    };
    tokio::time::sleep(Duration::from_secs(15)).await;
    loop {
        if let Err(err) = check_for_update(&app, pubkey).await {
            eprintln!("JezoDrive: update check failed: {err}");
        }
        tokio::time::sleep(Duration::from_secs(6 * 60 * 60)).await;
    }
}

#[cfg(windows)]
async fn check_for_update(app: &AppHandle, pubkey: &str) -> Result<(), Box<dyn std::error::Error>> {
    use tauri_plugin_updater::UpdaterExt;
    let Some(update) = app.updater_builder().pubkey(pubkey).build()?.check().await? else {
        return Ok(());
    };
    let bytes = update.download(|_, _| {}, || {}).await?;
    let strings = crate::i18n::strings();
    let dialog = app
        .dialog()
        .message(strings.update_ready)
        .title("JezoDrive")
        .kind(MessageDialogKind::Info)
        .buttons(MessageDialogButtons::OkCancelCustom(strings.restart_now.into(), strings.later.into()));
    let restart = tauri::async_runtime::spawn_blocking(move || dialog.blocking_show()).await?;
    if !restart {
        return Ok(()); // asked again at the next check
    }
    // On Windows this starts the installer (passive mode) and quits the app;
    // the installer starts the new version.
    update.install(bytes)?;
    app.restart();
}

/// Debug builds: the selftest script reports here, then the app quits.
#[cfg(debug_assertions)]
#[tauri::command]
fn jezo_selftest_report(app: AppHandle, report: String) {
    println!("JEZODRIVE_SELFTEST {report}");
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(300));
        app.exit(0);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn offline_url_keeps_the_page() {
        let url = offline_url("https://jezodrive.duckdns.org/pad/#/2/pad/edit/abc").unwrap();
        assert!(url.as_str().starts_with(LOCAL_BASE));
        let next: Vec<_> = url.query_pairs().filter(|(k, _)| k == "next").map(|(_, v)| v.to_string()).collect();
        assert_eq!(next, vec!["https://jezodrive.duckdns.org/pad/#/2/pad/edit/abc".to_string()]);
    }
}
