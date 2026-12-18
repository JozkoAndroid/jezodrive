//! Which URLs the app window may show. Everything outside JezoDrive opens in
//! the system browser (or the app the system picks for mailto: and tel:).

use tauri::{AppHandle, Runtime};
use tauri_plugin_opener::OpenerExt;
use url::Url;

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Nav {
    /// Show it in the app.
    Allow,
    /// Hand it to the operating system.
    External,
    /// Refuse it.
    Deny,
}

const APP_HOSTS: &[&str] = &[
    "jezodrive.duckdns.org",
    "sandbox.jezodrive.duckdns.org",
    // The bundled start page and Tauri's own protocols.
    "tauri.localhost",
    "ipc.localhost",
    "asset.localhost",
];

pub fn classify(url: &Url) -> Nav {
    match url.scheme() {
        "about" | "blob" | "data" | "tauri" | "asset" | "ipc" => Nav::Allow,
        "http" | "https" => {
            let host = url.host_str().unwrap_or("").trim_end_matches('.').to_ascii_lowercase();
            if APP_HOSTS.contains(&host.as_str()) {
                Nav::Allow
            } else {
                Nav::External
            }
        }
        "mailto" | "tel" | "sms" => Nav::External,
        _ => Nav::Deny,
    }
}

/// Opens a URL with the operating system, off the calling thread: the
/// navigation callbacks run on the UI thread and must return at once.
pub fn open_external<R: Runtime>(app: &AppHandle<R>, url: &Url) {
    if classify(url) != Nav::External {
        return;
    }
    let app = app.clone();
    let url = url.to_string();
    tauri::async_runtime::spawn(async move {
        if let Err(err) = app.opener().open_url(url, None::<String>) {
            eprintln!("JezoDrive: could not open a link externally: {err}");
        }
    });
}

/// Navigation policy for every app window.
pub fn allow<R: Runtime>(app: &AppHandle<R>, url: &Url) -> bool {
    match classify(url) {
        Nav::Allow => true,
        Nav::External => {
            open_external(app, url);
            false
        }
        Nav::Deny => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn c(s: &str) -> Nav {
        classify(&Url::parse(s).unwrap())
    }

    #[test]
    fn own_pages_stay_in_the_app() {
        assert_eq!(c("https://jezodrive.duckdns.org/drive/"), Nav::Allow);
        assert_eq!(c("https://JEZODRIVE.duckdns.org./pad/#/2/x"), Nav::Allow);
        assert_eq!(c("https://sandbox.jezodrive.duckdns.org/sheet/inner.html"), Nav::Allow);
        assert_eq!(c("http://tauri.localhost/index.html?offline=1"), Nav::Allow);
        assert_eq!(c("tauri://localhost/index.html"), Nav::Allow);
        assert_eq!(c("about:blank"), Nav::Allow);
        assert_eq!(c("blob:https://jezodrive.duckdns.org/1234"), Nav::Allow);
    }

    #[test]
    fn other_sites_open_outside() {
        assert_eq!(c("https://example.com/"), Nav::External);
        assert_eq!(c("https://jezodrive.duckdns.org.evil.example/"), Nav::External);
        assert_eq!(c("https://evil-jezodrive.duckdns.org/"), Nav::External);
        assert_eq!(c("http://github.com/JozkoAndroid/jezodrive"), Nav::External);
        assert_eq!(c("mailto:someone@example.com"), Nav::External);
    }

    #[test]
    fn odd_schemes_are_refused() {
        assert_eq!(c("file:///C:/Windows/win.ini"), Nav::Deny);
        assert_eq!(c("javascript:alert(1)"), Nav::Deny);
        assert_eq!(c("intent://scan/#Intent;scheme=zxing;end"), Nav::Deny);
    }
}
