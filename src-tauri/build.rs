fn main() {
    println!("cargo:rerun-if-changed=../.env");

    let file_values: std::collections::HashMap<_, _> = match dotenvy::from_path_iter("../.env") {
        Ok(entries) => entries
            .collect::<Result<_, _>>()
            .unwrap_or_else(|_| panic!("Invalid .env file")),
        Err(dotenvy::Error::Io(error)) if error.kind() == std::io::ErrorKind::NotFound => {
            Default::default()
        }
        Err(_) => panic!("Could not open .env file"),
    };

    for key in ["GOOGLE_DESKTOP_CLIENT_ID", "GOOGLE_DESKTOP_CLIENT_SECRET"] {
        println!("cargo:rerun-if-env-changed={key}");

        if let Some(value) = std::env::var(key)
            .ok()
            .or_else(|| file_values.get(key).cloned())
        {
            assert!(!value.contains(['\r', '\n']), "Invalid {key}");

            println!("cargo:rustc-env={key}={value}");
        }
    }

    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "google_sign_in",
            "google_sign_in_configured",
            "export_journal",
            "open_about",
            "show_main_window",
        ]),
    ))
    .expect("Could not build Tauri app");
}
