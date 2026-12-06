use base64::{engine::general_purpose, Engine as _};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

/// 解 data URL、跳存檔對話框、寫檔。使用者取消回 Ok(false)。
fn save_data_url(
    app: &AppHandle,
    data_url: &str,
    default_name: &str,
    mime: &str,
    filter_name: &str,
    ext: &str,
) -> Result<bool, String> {
    let prefix = format!("data:{mime};base64,");
    let b64 = data_url
        .strip_prefix(prefix.as_str())
        .ok_or_else(|| "invalid data url".to_string())?;
    let bytes = general_purpose::STANDARD
        .decode(b64.as_bytes())
        .map_err(|e| e.to_string())?;

    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_file_name(default_name)
        .add_filter(filter_name, &[ext])
        .save_file(move |path| {
            let _ = tx.send(path);
        });
    let chosen = rx.recv().map_err(|e| e.to_string())?;

    let Some(path) = chosen else {
        return Ok(false);
    };
    let path_buf = path
        .into_path()
        .map_err(|e| format!("invalid save path: {e}"))?;
    std::fs::write(&path_buf, &bytes).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn save_png(app: AppHandle, data_url: String, default_name: String) -> Result<bool, String> {
    save_data_url(&app, &data_url, &default_name, "image/png", "PNG", "png")
}

#[tauri::command]
async fn save_gif(app: AppHandle, data_url: String, default_name: String) -> Result<bool, String> {
    save_data_url(&app, &data_url, &default_name, "image/gif", "GIF", "gif")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![save_png, save_gif])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
