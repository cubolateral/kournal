mod storage;

use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};
use tauri::{webview::Color, Manager, State, WebviewWindow};
use tauri_plugin_opener::OpenerExt;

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

#[cfg(target_os = "android")]
#[tauri::command]
fn android_startup_content_ready(window: WebviewWindow, animate: bool) -> Result<(), String> {
    window
        .with_webview(move |webview| {
            webview.jni_handle().exec(move |env, activity, view| {
                if let Err(error) = env.call_method(
                    activity,
                    "startupContentReady",
                    "(Landroid/webkit/WebView;Z)V",
                    &[
                        jni::objects::JValue::Object(view),
                        jni::objects::JValue::Bool(u8::from(animate)),
                    ],
                ) {
                    let _ = env.exception_clear();
                    eprintln!("Could not dismiss the Android splash: {error}");
                }
            });
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn open_about(app: tauri::AppHandle, path: &str) -> Result<(), &'static str> {
    let url = match path {
        "" => "https://github.com/cubolateral/kournal",
        "/issues/new" => "https://github.com/cubolateral/kournal/issues/new",
        _ => return Err("Unknown Kournal link."),
    };

    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|_| "Could not open your browser.")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AtomicBool::new(false))
        .setup(|app| {
            #[cfg(target_os = "android")]
            if let Some(webview) = app.get_webview_window("main") {
                webview.with_webview(|webview| {
                    webview.jni_handle().exec(|env, _, view| {
                        // Android draws the WebView's own scrollbars outside the page CSS.
                        for method in [
                            "setVerticalScrollBarEnabled",
                            "setHorizontalScrollBarEnabled",
                        ] {
                            if let Err(error) = env.call_method(
                                view,
                                method,
                                "(Z)V",
                                &[jni::objects::JValue::Bool(0)],
                            ) {
                                let _ = env.exception_clear();
                                eprintln!(
                                    "Could not call {method} on the Android WebView: {error}"
                                );
                            }
                        }
                    });
                })?;
            }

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
            storage::load_journal,
            storage::save_journal,
            storage::load_device_preferences,
            storage::save_device_preferences,
            open_about,
            show_main_window,
            #[cfg(target_os = "android")]
            android_startup_content_ready
        ])
        .run(tauri::generate_context!())
        .expect("Could not run Kournal");
}
