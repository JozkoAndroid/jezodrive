fn main() {
    // Our own IPC commands get explicit permissions, so the remote capability
    // can allow exactly these and nothing else (see capabilities/remote.json).
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "jezo_take_file",
            "jezo_file_chunk",
            "jezo_save_begin",
            "jezo_save_chunk",
            "jezo_save_end",
            "jezo_open_external",
            "jezo_selftest_report",
        ]),
    ))
    .expect("failed to run tauri-build");
}
