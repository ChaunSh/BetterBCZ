//! Native Windows XInput polling bridge (`xinput1_4.dll` -> `xinput1_3.dll` -> `xinput9_1_0.dll`).
//! On Android/non-Windows platforms, compiles as a zero-overhead stub while Android WebView's
//! standard W3C Gamepad API handles Bluetooth/USB/XInput controllers directly.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct XInputButtonEvent {
    pub controller_index: u32,
    pub button: String,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct XInputStatus {
    pub native_supported: bool,
    pub connected_count: u32,
    pub connected_slots: Vec<u32>,
}

/// Decodes raw XInput gamepad state into active canonical button codes.
pub fn decode_xinput_buttons(
    w_buttons: u16,
    b_left_trigger: u8,
    b_right_trigger: u8,
    s_thumb_lx: i16,
    s_thumb_ly: i16,
) -> Vec<&'static str> {
    let mut out = Vec::with_capacity(8);

    const MAP: &[(u16, &str)] = &[
        (0x0001, "DPadUp"),
        (0x0002, "DPadDown"),
        (0x0004, "DPadLeft"),
        (0x0008, "DPadRight"),
        (0x0010, "Start"),
        (0x0020, "Back"),
        (0x0040, "LS"),
        (0x0080, "RS"),
        (0x0100, "LB"),
        (0x0200, "RB"),
        (0x1000, "A"),
        (0x2000, "B"),
        (0x4000, "X"),
        (0x8000, "Y"),
    ];

    for &(mask, name) in MAP {
        if (w_buttons & mask) != 0 {
            out.push(name);
        }
    }

    if b_left_trigger >= 120 {
        out.push("LT");
    }
    if b_right_trigger >= 120 {
        out.push("RT");
    }

    // Left analog stick directional mapping (only if D-Pad direction not already pressed)
    const STICK_DEADZONE: i16 = 18_000;
    if s_thumb_ly >= STICK_DEADZONE && !out.contains(&"DPadUp") {
        out.push("DPadUp");
    } else if s_thumb_ly <= -STICK_DEADZONE && !out.contains(&"DPadDown") {
        out.push("DPadDown");
    }
    if s_thumb_lx <= -STICK_DEADZONE && !out.contains(&"DPadLeft") {
        out.push("DPadLeft");
    } else if s_thumb_lx >= STICK_DEADZONE && !out.contains(&"DPadRight") {
        out.push("DPadRight");
    }

    out
}

#[cfg(windows)]
mod platform {
    use super::*;
    use std::collections::HashSet;
    use std::ffi::c_void;
    use std::sync::{OnceLock, RwLock};
    use std::time::Duration;
    use tauri::{AppHandle, Emitter};

    #[repr(C)]
    #[derive(Default, Copy, Clone)]
    struct XInputGamepad {
        w_buttons: u16,
        b_left_trigger: u8,
        b_right_trigger: u8,
        s_thumb_lx: i16,
        s_thumb_ly: i16,
        s_thumb_rx: i16,
        s_thumb_ry: i16,
    }

    #[repr(C)]
    #[derive(Default, Copy, Clone)]
    struct XInputState {
        dw_packet_number: u32,
        gamepad: XInputGamepad,
    }

    type XInputGetStateFn = unsafe extern "system" fn(u32, *mut XInputState) -> u32;

    #[link(name = "kernel32")]
    extern "system" {
        fn LoadLibraryA(lp_lib_file_name: *const u8) -> *mut c_void;
        fn GetProcAddress(h_module: *mut c_void, lp_proc_name: *const u8) -> *mut c_void;
    }

    static STATUS: OnceLock<RwLock<XInputStatus>> = OnceLock::new();

    fn status_lock() -> &'static RwLock<XInputStatus> {
        STATUS.get_or_init(|| {
            RwLock::new(XInputStatus {
                native_supported: true,
                connected_count: 0,
                connected_slots: Vec::new(),
            })
        })
    }

    unsafe fn load_xinput_get_state() -> Option<XInputGetStateFn> {
        const DLLS: &[&[u8]] = &[
            b"xinput1_4.dll\0",
            b"xinput1_3.dll\0",
            b"xinput9_1_0.dll\0",
        ];
        for dll in DLLS {
            let handle = LoadLibraryA(dll.as_ptr());
            if !handle.is_null() {
                let proc = GetProcAddress(handle, b"XInputGetState\0".as_ptr());
                if !proc.is_null() {
                    return Some(std::mem::transmute::<*mut c_void, XInputGetStateFn>(proc));
                }
            }
        }
        None
    }

    pub fn current_status() -> XInputStatus {
        status_lock()
            .read()
            .map(|g| g.clone())
            .unwrap_or_default()
    }

    pub fn spawn_xinput_listener(app: AppHandle) {
        std::thread::Builder::new()
            .name("betterbcz-xinput".to_string())
            .spawn(move || {
                let get_state = match unsafe { load_xinput_get_state() } {
                    Some(f) => f,
                    None => {
                        if let Ok(mut g) = status_lock().write() {
                            g.native_supported = false;
                        }
                        return;
                    }
                };

                let mut prev_pressed: [HashSet<&'static str>; 4] = Default::default();
                let mut prev_slots: Vec<u32> = Vec::new();

                loop {
                    let mut connected_slots = Vec::new();

                    for slot in 0u32..4u32 {
                        let mut state = XInputState::default();
                        let res = unsafe { get_state(slot, &mut state) };
                        if res == 0 {
                            connected_slots.push(slot);
                            let now_vec = decode_xinput_buttons(
                                state.gamepad.w_buttons,
                                state.gamepad.b_left_trigger,
                                state.gamepad.b_right_trigger,
                                state.gamepad.s_thumb_lx,
                                state.gamepad.s_thumb_ly,
                            );
                            let now_set: HashSet<&'static str> = now_vec.iter().copied().collect();

                            // Emit rising edges only (newly pressed buttons)
                            for btn in &now_vec {
                                if !prev_pressed[slot as usize].contains(btn) {
                                    let _ = app.emit(
                                        "xinput-button",
                                        XInputButtonEvent {
                                            controller_index: slot,
                                            button: (*btn).to_string(),
                                        },
                                    );
                                }
                            }
                            prev_pressed[slot as usize] = now_set;
                        } else if !prev_pressed[slot as usize].is_empty() {
                            prev_pressed[slot as usize].clear();
                        }
                    }

                    if connected_slots != prev_slots {
                        prev_slots = connected_slots.clone();
                        let snapshot = XInputStatus {
                            native_supported: true,
                            connected_count: connected_slots.len() as u32,
                            connected_slots,
                        };
                        if let Ok(mut g) = status_lock().write() {
                            *g = snapshot.clone();
                        }
                        let _ = app.emit("xinput-status", snapshot);
                    }

                    // 16ms low-latency polling when connected; gentle 250ms idle when unplugged
                    let sleep_ms = if prev_slots.is_empty() { 250 } else { 16 };
                    std::thread::sleep(Duration::from_millis(sleep_ms));
                }
            })
            .ok();
    }
}

#[cfg(not(windows))]
mod platform {
    use super::*;
    use tauri::AppHandle;

    pub fn current_status() -> XInputStatus {
        XInputStatus {
            native_supported: false,
            connected_count: 0,
            connected_slots: Vec::new(),
        }
    }

    pub fn spawn_xinput_listener(_app: AppHandle) {
        // Android uses system WebView W3C Gamepad API directly for Bluetooth/USB/XInput controllers.
    }
}

pub use platform::{current_status, spawn_xinput_listener};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_xinput_buttons_triggers_and_stick() {
        let btns = decode_xinput_buttons(0x1000 | 0x0100, 200, 10, 0, 24_000);
        assert!(btns.contains(&"A"));
        assert!(btns.contains(&"LB"));
        assert!(btns.contains(&"LT"));
        assert!(!btns.contains(&"RT"));
        assert!(btns.contains(&"DPadUp"));
    }
}
