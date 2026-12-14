#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod google;

use std::{
    fs::OpenOptions,
    io::{ErrorKind, Write},
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};
use tauri::{webview::Color, Manager, State, WebviewWindow};

#[tauri::command]
fn show_main_window(
    window: WebviewWindow,
    light: bool,
    shown: State<'_, AtomicBool>,
) -> Result<(), String> {
    if shown.load(Ordering::Relaxed) {
        return Ok(());
    }

    let background = if light {
        Color(255, 255, 255, 255)
    } else {
        Color(0, 0, 0, 255)
    };

    let _ = window.set_background_color(Some(background));
    window.show().map_err(|error| error.to_string())?;
    shown.store(true, Ordering::Relaxed);

    Ok(())
}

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
        .manage(AtomicBool::new(false))
        .setup(|app| {
            let app = app.handle().clone();

            // Recover the window if the document fails before it can signal readiness.
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(15));
                if !app.state::<AtomicBool>().load(Ordering::Relaxed) {
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.show();
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            google::google_sign_in,
            google::google_sign_in_configured,
            export_journal,
            open_about,
            show_main_window
        ])
        .run(tauri::generate_context!())
        .expect("Could not run Kournal");
}
