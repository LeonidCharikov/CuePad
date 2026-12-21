#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use enigo::{Direction, Enigo, Key, Keyboard, Settings};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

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
        other => other.chars().next().map(|c| Key::Unicode(c.to_ascii_lowercase())),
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

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![sync_global_hotkeys, set_ptt_state])
        .run(tauri::generate_context!())
        .expect("error while running CuePad desktop application");
}
