//! Files opened from Windows (double-click, "Open with") and files the website
//! saves (`JezoNative.saveFile`). Data crosses the IPC bridge in base64 chunks
//! so big files never travel as one huge message.

use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime, State, Webview};

/// File types JezoDrive opens (also listed in tauri.conf.json and the Android manifest).
pub const TYPES: &[(&str, &str)] = &[
    ("pdf", "application/pdf"),
    ("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    ("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    ("pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"),
    ("odt", "application/vnd.oasis.opendocument.text"),
    ("ods", "application/vnd.oasis.opendocument.spreadsheet"),
    ("odp", "application/vnd.oasis.opendocument.presentation"),
    ("doc", "application/msword"),
    ("xls", "application/vnd.ms-excel"),
    ("ppt", "application/vnd.ms-powerpoint"),
    ("md", "text/markdown"),
    ("txt", "text/plain"),
];

/// Largest file taken from the operating system.
pub const MAX_FILE: u64 = 200 * 1024 * 1024;
/// Bytes per chunk sent to the page. A multiple of 3, so the base64 parts
/// can simply be joined.
pub const CHUNK: usize = 3 * 1024 * 1024;

pub fn mime_for(name: &str) -> Option<&'static str> {
    let ext = Path::new(name).extension()?.to_str()?.to_ascii_lowercase();
    TYPES.iter().find(|(e, _)| *e == ext).map(|(_, m)| *m)
}

pub struct NativeFile {
    pub name: String,
    pub mime: String,
    pub bytes: Vec<u8>,
}

struct Saving {
    name: String,
    bytes: Vec<u8>,
}

#[derive(Default)]
pub struct Pending {
    queue: Mutex<VecDeque<NativeFile>>,
    taking: Mutex<HashMap<u32, NativeFile>>,
    saving: Mutex<HashMap<u32, Saving>>,
    next_id: AtomicU32,
}

impl Pending {
    pub fn push(&self, file: NativeFile) {
        self.queue.lock().unwrap().push_back(file);
    }
    fn id(&self) -> u32 {
        self.next_id.fetch_add(1, Ordering::Relaxed) + 1
    }
}

#[derive(Serialize, Debug, PartialEq)]
pub struct FileMeta {
    pub id: u32,
    pub name: String,
    #[serde(rename = "type")]
    pub mime: String,
    pub size: u64,
    pub chunks: u32,
}

/// Reads the file paths in command-line arguments (Explorer passes one path per
/// launch; the single-instance plugin forwards later launches here).
/// Returns the problems to show to the user.
pub fn accept_args<R: Runtime>(
    app: &AppHandle<R>,
    args: impl IntoIterator<Item = String>,
    cwd: Option<&Path>,
) -> Vec<String> {
    let state = app.state::<Pending>();
    let mut added = 0;
    let mut problems = Vec::new();
    let strings = crate::i18n::strings();
    for arg in args {
        if arg.is_empty() || arg.starts_with('-') {
            continue;
        }
        let mut path = PathBuf::from(&arg);
        if path.is_relative() {
            if let Some(cwd) = cwd {
                path = cwd.join(path);
            }
        }
        if !path.is_file() {
            continue;
        }
        match read_file(&path) {
            Ok(file) => {
                state.push(file);
                added += 1;
            }
            Err(ReadError::TooLarge) => problems.push(format!("{}\n{}", strings.too_large, path.display())),
            Err(ReadError::Other) => problems.push(format!("{}\n{}", strings.cannot_open, path.display())),
            Err(ReadError::Unsupported) => {}
        }
    }
    if added > 0 {
        notify_page(app);
    }
    problems
}

#[derive(Debug, PartialEq)]
pub enum ReadError {
    Unsupported,
    TooLarge,
    Other,
}

pub fn read_file(path: &Path) -> Result<NativeFile, ReadError> {
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or(ReadError::Other)?
        .to_string();
    let mime = mime_for(&name).ok_or(ReadError::Unsupported)?;
    let len = std::fs::metadata(path).map_err(|_| ReadError::Other)?.len();
    if len > MAX_FILE {
        return Err(ReadError::TooLarge);
    }
    let bytes = std::fs::read(path).map_err(|_| ReadError::Other)?;
    Ok(NativeFile { name, mime: mime.to_string(), bytes })
}

/// Tells the page that files are waiting: the drive takes them at once, any
/// other JezoDrive page is replaced by the drive, the start page goes there by itself.
pub fn notify_page<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_webview_window("main") else { return };
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    let url = window.url().ok();
    match url {
        Some(url) if url.as_str().starts_with(crate::DRIVE_URL) => {
            let _ = window.eval("window.dispatchEvent(new Event('jezo-native-file'))");
        }
        Some(url) if crate::nav::classify(&url) == crate::nav::Nav::Allow
            && !url.as_str().starts_with(crate::ORIGIN) => {
            // The start page or the offline screen: it opens the drive by itself.
        }
        _ => {
            if let Ok(drive) = crate::DRIVE_URL.parse() {
                let _ = window.navigate(drive);
            }
        }
    }
}

/// Every command checks the caller too (the capability already limits them
/// to the main frame of https://jezodrive.duckdns.org).
fn check_caller<R: Runtime>(webview: &Webview<R>) -> Result<(), String> {
    match webview.url() {
        Ok(url) if url.origin().ascii_serialization() == crate::ORIGIN => Ok(()),
        _ => Err("not allowed".into()),
    }
}

pub fn chunk_count(size: usize) -> u32 {
    size.div_ceil(CHUNK).max(1) as u32
}

pub fn take_meta(state: &Pending) -> Option<FileMeta> {
    let file = state.queue.lock().unwrap().pop_front()?;
    let id = state.id();
    let meta = FileMeta {
        id,
        name: file.name.clone(),
        mime: file.mime.clone(),
        size: file.bytes.len() as u64,
        chunks: chunk_count(file.bytes.len()),
    };
    state.taking.lock().unwrap().insert(id, file);
    Some(meta)
}

pub fn take_chunk(state: &Pending, id: u32, index: u32) -> Result<String, String> {
    let mut taking = state.taking.lock().unwrap();
    let file = taking.get(&id).ok_or("unknown file")?;
    let start = index as usize * CHUNK;
    if start > file.bytes.len() || (start == file.bytes.len() && start != 0) {
        return Err("bad chunk".into());
    }
    let end = (start + CHUNK).min(file.bytes.len());
    let data = B64.encode(&file.bytes[start..end]);
    if end == file.bytes.len() {
        taking.remove(&id);
    }
    Ok(data)
}

#[tauri::command]
pub fn jezo_take_file<R: Runtime>(webview: Webview<R>, state: State<'_, Pending>) -> Result<Option<FileMeta>, String> {
    check_caller(&webview)?;
    Ok(take_meta(&state))
}

#[tauri::command]
pub async fn jezo_file_chunk<R: Runtime>(
    webview: Webview<R>,
    state: State<'_, Pending>,
    id: u32,
    index: u32,
) -> Result<String, String> {
    check_caller(&webview)?;
    take_chunk(&state, id, index)
}

#[tauri::command]
pub fn jezo_save_begin<R: Runtime>(
    webview: Webview<R>,
    state: State<'_, Pending>,
    name: String,
) -> Result<u32, String> {
    check_caller(&webview)?;
    let id = state.id();
    state.saving.lock().unwrap().insert(id, Saving { name, bytes: Vec::new() });
    Ok(id)
}

#[tauri::command]
pub async fn jezo_save_chunk<R: Runtime>(
    webview: Webview<R>,
    state: State<'_, Pending>,
    id: u32,
    data: String,
) -> Result<(), String> {
    check_caller(&webview)?;
    let bytes = B64.decode(data.as_bytes()).map_err(|_| "bad data")?;
    let mut saving = state.saving.lock().unwrap();
    let entry = saving.get_mut(&id).ok_or("unknown save")?;
    if entry.bytes.len() as u64 + bytes.len() as u64 > 2 * MAX_FILE {
        saving.remove(&id);
        return Err("too large".into());
    }
    entry.bytes.extend_from_slice(&bytes);
    Ok(())
}

#[derive(Serialize)]
pub struct SaveResult {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    path: Option<String>,
}

#[tauri::command]
pub async fn jezo_save_end<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    state: State<'_, Pending>,
    id: u32,
) -> Result<SaveResult, String> {
    check_caller(&webview)?;
    let entry = state.saving.lock().unwrap().remove(&id).ok_or("unknown save")?;
    let dir = downloads_dir(&app).ok_or("no downloads folder")?;
    let _ = std::fs::create_dir_all(&dir);
    let path = unique_path(&dir, &sanitize_name(&entry.name));
    match std::fs::write(&path, &entry.bytes) {
        Ok(()) => Ok(SaveResult { ok: true, path: Some(path.display().to_string()) }),
        Err(err) => {
            eprintln!("JezoDrive: saving a download failed: {err}");
            Ok(SaveResult { ok: false, path: None })
        }
    }
}

#[tauri::command]
pub fn jezo_open_external<R: Runtime>(app: AppHandle<R>, webview: Webview<R>, url: String) -> Result<(), String> {
    check_caller(&webview)?;
    let url = url::Url::parse(&url).map_err(|_| "bad url")?;
    crate::nav::open_external(&app, &url);
    Ok(())
}

fn downloads_dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    app.path()
        .download_dir()
        .ok()
        .or_else(|| app.path().home_dir().ok().map(|h| h.join("Downloads")))
}

/// A file name that is safe on Windows: no path parts, reserved characters
/// or reserved device names, not empty, not too long.
pub fn sanitize_name(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("");
    let mut out: String = base
        .chars()
        .map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '_' } else { c })
        .collect();
    out = out.trim().trim_end_matches(['.', ' ']).trim_start_matches('.').to_string();
    let stem = out.split('.').next().unwrap_or("").to_ascii_uppercase();
    const RESERVED: &[&str] = &[
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    if RESERVED.contains(&stem.as_str()) {
        out = format!("_{out}");
    }
    if out.is_empty() {
        out = "download".into();
    }
    if out.chars().count() > 180 {
        let ext: String = Path::new(&out)
            .extension()
            .and_then(|e| e.to_str())
            .filter(|e| e.len() <= 10)
            .map(|e| format!(".{e}"))
            .unwrap_or_default();
        let keep: String = out.chars().take(180 - ext.chars().count()).collect();
        out = format!("{keep}{ext}");
    }
    out
}

/// `name.pdf`, then `name (1).pdf`, `name (2).pdf`, ... like browsers do.
pub fn unique_path(dir: &Path, name: &str) -> PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let p = Path::new(name);
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or(name);
    let ext = p.extension().and_then(|e| e.to_str()).map(|e| format!(".{e}")).unwrap_or_default();
    (1..10_000)
        .map(|i| dir.join(format!("{stem} ({i}){ext}")))
        .find(|p| !p.exists())
        .unwrap_or(first)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_the_file_types() {
        assert_eq!(mime_for("Report.PDF"), Some("application/pdf"));
        assert_eq!(mime_for("a.b.docx").unwrap(), TYPES[1].1);
        assert_eq!(mime_for("notes.md"), Some("text/markdown"));
        assert_eq!(mime_for("photo.jpg"), None);
        assert_eq!(mime_for("README"), None);
        assert_eq!(TYPES.len(), 12);
    }

    #[test]
    fn names_are_safe() {
        assert_eq!(sanitize_name("..\\..\\evil.exe"), "evil.exe");
        assert_eq!(sanitize_name("a/b/c:d?.pdf"), "c_d_.pdf");
        assert_eq!(sanitize_name("CON.txt"), "_CON.txt");
        assert_eq!(sanitize_name("   "), "download");
        assert_eq!(sanitize_name("trailing. . "), "trailing");
        let long = format!("{}.docx", "x".repeat(400));
        let s = sanitize_name(&long);
        assert_eq!(s.chars().count(), 180);
        assert!(s.ends_with(".docx"));
    }

    #[test]
    fn unique_names() {
        let dir = std::env::temp_dir().join(format!("jezo-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let a = unique_path(&dir, "x.txt");
        std::fs::write(&a, b"1").unwrap();
        let b = unique_path(&dir, "x.txt");
        assert_eq!(b.file_name().unwrap(), "x (1).txt");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn chunks_join_to_the_whole_file() {
        let state = Pending::default();
        let bytes: Vec<u8> = (0..(CHUNK * 2 + 5)).map(|i| (i % 251) as u8).collect();
        state.push(NativeFile { name: "big.pdf".into(), mime: "application/pdf".into(), bytes: bytes.clone() });
        let meta = take_meta(&state).unwrap();
        assert_eq!(meta.chunks, 3);
        assert_eq!(meta.size, bytes.len() as u64);
        let joined: String = (0..meta.chunks).map(|i| take_chunk(&state, meta.id, i).unwrap()).collect();
        assert_eq!(B64.decode(joined).unwrap(), bytes);
        // the file is gone once its last chunk was read
        assert!(take_chunk(&state, meta.id, 0).is_err());
        assert!(take_meta(&state).is_none());
    }

    #[test]
    fn empty_file_has_one_chunk() {
        let state = Pending::default();
        state.push(NativeFile { name: "empty.txt".into(), mime: "text/plain".into(), bytes: vec![] });
        let meta = take_meta(&state).unwrap();
        assert_eq!(meta.chunks, 1);
        assert_eq!(take_chunk(&state, meta.id, 0).unwrap(), "");
    }

    #[test]
    fn read_file_checks_type_and_size() {
        let dir = std::env::temp_dir().join(format!("jezo-read-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let ok = dir.join("Notes.md");
        std::fs::write(&ok, b"# hi").unwrap();
        let f = read_file(&ok).unwrap();
        assert_eq!((f.name.as_str(), f.mime.as_str(), f.bytes.len()), ("Notes.md", "text/markdown", 4));
        let bad = dir.join("x.exe");
        std::fs::write(&bad, b"MZ").unwrap();
        assert_eq!(read_file(&bad).err(), Some(ReadError::Unsupported));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
