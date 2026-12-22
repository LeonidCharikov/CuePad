#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use enigo::{Direction, Enigo, Key, Keyboard, Settings};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_updater::UpdaterExt;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HotkeyBinding {
    accelerator: String,
    sound_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TriggerPayload {
    sound_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfoPayload {
    version: String,
    current_version: String,
    notes: String,
    date: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressPayload {
    downloaded: u64,
    total: Option<u64>,
    percent: Option<u8>,
}

/// Replaces all OS-level global hotkeys and forwards both Pressed and Released
/// events so One-Shot, Toggle, and Hold-to-Play work reliably in fullscreen games.
#[tauri::command]
fn sync_global_hotkeys(app: AppHandle, bindings: Vec<HotkeyBinding>) -> Result<usize, String> {
    let manager = app.global_shortcut();
    manager
        .unregister_all()
        .map_err(|e| format!("Failed to clear existing global hotkeys: {e}"))?;

    let mut registered = 0usize;

    for binding in bindings {
        let accel = binding.accelerator.trim();
        if accel.is_empty() {
            continue;
        }

        let shortcut: Shortcut = match accel.parse() {
            Ok(parsed) => parsed,
            Err(_) => continue,
        };

        let sound_id = binding.sound_id.clone();
        let app_handle = app.clone();

        if manager
            .on_shortcut(shortcut, move |_app, _shortcut, event| match event.state {
                ShortcutState::Pressed => {
                    let _ = app_handle.emit(
                        "cuepad://hotkey-triggered",
                        TriggerPayload {
                            sound_id: sound_id.clone(),
                        },
                    );
                }
                ShortcutState::Released => {
                    let _ = app_handle.emit(
                        "cuepad://hotkey-released",
                        TriggerPayload {
                            sound_id: sound_id.clone(),
                        },
                    );
                }
            })
            .is_ok()
        {
            registered += 1;
        }
    }

    Ok(registered)
}

fn parse_ptt_key(raw: &str) -> Option<Key> {
    let token = raw.split('+').last()?.trim();
    match token.to_ascii_lowercase().as_str() {
        "space" => Some(Key::Space),
        "capslock" => Some(Key::CapsLock),
        "tab" => Some(Key::Tab),
        "shift" => Some(Key::Shift),
        "ctrl" | "control" => Some(Key::Control),
        "alt" => Some(Key::Alt),
        "f1" => Some(Key::F1),
        "f2" => Some(Key::F2),
        "f3" => Some(Key::F3),
        "f4" => Some(Key::F4),
        "f5" => Some(Key::F5),
        "f6" => Some(Key::F6),
        "f7" => Some(Key::F7),
        "f8" => Some(Key::F8),
        "f9" => Some(Key::F9),
        "f10" => Some(Key::F10),
        "f11" => Some(Key::F11),
        "f12" => Some(Key::F12),
        other => other
            .chars()
            .next()
            .map(|c| Key::Unicode(c.to_ascii_lowercase())),
    }
}

/// Holds or releases the user's configured in-game Push-To-Talk key automatically
/// while CuePad audio clips are playing.
#[tauri::command]
fn set_ptt_state(key: String, pressed: bool) -> Result<(), String> {
    let parsed = parse_ptt_key(&key).ok_or_else(|| format!("Unsupported PTT key: {key}"))?;
    let mut enigo = Enigo::new(&Settings::default())
        .map_err(|e| format!("Failed to initialize OS input injector: {e}"))?;
    let direction = if pressed {
        Direction::Press
    } else {
        Direction::Release
    };
    enigo
        .key(parsed, direction)
        .map_err(|e| format!("Failed to send PTT key state: {e}"))
}

/// Checks GitHub Releases latest.json for a signed CuePad update.
#[tauri::command]
async fn check_for_update(app: AppHandle) -> Result<Option<UpdateInfoPayload>, String> {
    let updater = app
        .updater()
        .map_err(|e| format!("Updater plugin unavailable: {e}"))?;

    let update = updater
        .check()
        .await
        .map_err(|e| format!("Failed to check for updates: {e}"))?;

    Ok(update.map(|u| UpdateInfoPayload {
        version: u.version.clone(),
        current_version: u.current_version.clone(),
        notes: u.body.clone().unwrap_or_default(),
        date: u.date.map(|d| d.to_string()),
    }))
}

/// Downloads, cryptographically verifies, installs, and restarts into the latest CuePad release.
#[tauri::command]
async fn download_and_install_update(app: AppHandle) -> Result<(), String> {
    let updater = app
        .updater()
        .map_err(|e| format!("Updater plugin unavailable: {e}"))?;

    let update = updater
        .check()
        .await
        .map_err(|e| format!("Update check failed: {e}"))?
        .ok_or_else(|| "CuePad is already up to date.".to_string())?;

    let mut downloaded_total: u64 = 0;
    let progress_app = app.clone();

    update
        .download_and_install(
            move |chunk_length, content_length| {
                downloaded_total += chunk_length as u64;
                let percent = content_length.map(|total| {
                    if total == 0 {
                        0
                    } else {
                        ((downloaded_total.saturating_mul(100)) / total).min(100) as u8
                    }
                });
                let _ = progress_app.emit(
                    "cuepad://update-progress",
                    UpdateProgressPayload {
                        downloaded: downloaded_total,
                        total: content_length,
                        percent,
                    },
                );
            },
            || {},
        )
        .await
        .map_err(|e| format!("Failed to install update: {e}"))?;

    app.restart();
}

#[tauri::command]
fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn window_minimize(window: tauri::Window) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_toggle_maximize(window: tauri::Window) -> Result<bool, String> {
    let currently_max = window.is_maximized().map_err(|e| e.to_string())?;
    if currently_max {
        window.unmaximize().map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        window.maximize().map_err(|e| e.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
fn window_is_maximized(window: tauri::Window) -> Result<bool, String> {
    window.is_maximized().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_close(window: tauri::Window) -> Result<(), String> {
    window.close().map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            sync_global_hotkeys,
            set_ptt_state,
            check_for_update,
            download_and_install_update,
            get_app_version,
            window_minimize,
            window_toggle_maximize,
            window_is_maximized,
            window_close
        ])
        .run(tauri::generate_context!())
        .expect("error while running CuePad desktop application");
}
