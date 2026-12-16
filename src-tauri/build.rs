fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "load_journal",
            "save_journal",
            "load_device_preferences",
            "save_device_preferences",
            "open_about",
            "show_main_window",
        ]),
    ))
    .expect("Could not build Tauri app");
}
