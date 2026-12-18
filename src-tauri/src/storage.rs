use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};

async fn read_file(path: PathBuf) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || match fs::read_to_string(path) {
        Ok(contents) => Ok(Some(contents)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    })
    .await
    .map_err(|error| error.to_string())?
}

fn write_file(path: &Path, contents: &[u8]) -> Result<(), String> {
    let directory = path.parent().ok_or("Missing storage directory.")?;

    fs::create_dir_all(directory).map_err(|error| error.to_string())?;
    let mut file = tempfile::NamedTempFile::new_in(directory).map_err(|error| error.to_string())?;

    file.write_all(contents)
        .map_err(|error| error.to_string())?;
    file.as_file()
        .sync_all()
        .map_err(|error| error.to_string())?;
    file.persist(path).map_err(|error| error.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn load_journal(app: AppHandle) -> Result<Option<String>, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;

    read_file(directory.join("journal.json")).await
}

#[tauri::command]
pub fn save_journal(app: AppHandle, contents: &str, importing: bool) -> Result<(), String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let path = directory.join("journal.json");

    if importing {
        match fs::read(&path) {
            Ok(previous) => write_file(&directory.join("journal.before-import.json"), &previous)?,
            Err(error) if error.kind() == ErrorKind::NotFound => (),
            Err(error) => return Err(error.to_string()),
        }
    }

    write_file(&path, contents.as_bytes())
}

#[tauri::command]
pub async fn load_device_preferences(app: AppHandle) -> Result<Option<String>, String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;

    read_file(directory.join("settings.json")).await
}

#[tauri::command]
pub fn save_device_preferences(app: AppHandle, contents: &str) -> Result<(), String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;

    write_file(&directory.join("settings.json"), contents.as_bytes())
}
