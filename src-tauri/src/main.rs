#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod google;

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            google::google_sign_in,
            google::google_sign_in_configured
        ])
        .run(tauri::generate_context!())
        .expect("Could not run Kournal");
}
