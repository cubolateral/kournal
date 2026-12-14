#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod google;

use std::{
    fs::OpenOptions,
    io::{ErrorKind, Write},
};
use tauri::Manager;

#[tauri::command]
fn export_journal(app: tauri::AppHandle, contents: &str) -> Result<String, &'static str> {
    let downloads = app
        .path()
        .download_dir()
        .map_err(|_| "Downloads folder unavailable.")?;

    for number in 0..1000 {
        let name = if number == 0 {
            "kournal.json".to_owned()
        } else {
            format!("kournal-{number}.json")
        };
        let path = downloads.join(name);
        let mut file = match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => file,
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(_) => return Err("Could not create the export file."),
        };

        if file.write_all(contents.as_bytes()).is_err() {
            drop(file);
            let _ = std::fs::remove_file(&path);
            return Err("Could not write the export file.");
        }

        return Ok(path.display().to_string());
    }

    Err("Could not create the export file.")
}

#[tauri::command]
fn open_about(path: &str) -> Result<(), &'static str> {
    let url = match path {
        "" => "https://github.com/cubolateral/kournal",
        "/issues/new" => "https://github.com/cubolateral/kournal/issues/new",
        _ => return Err("Unknown Kournal link."),
    };

    open::that_detached(url).map_err(|_| "Could not open your browser.")
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            google::google_sign_in,
            google::google_sign_in_configured,
            export_journal,
            open_about
        ])
        .run(tauri::generate_context!())
        .expect("Could not run Kournal");
}
