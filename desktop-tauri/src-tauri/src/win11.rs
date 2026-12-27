use tauri::Window;

#[cfg(target_os = "windows")]
mod imp {
    use core::ffi::c_void;
    use tauri::Window;

    const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWA_BORDER_COLOR: u32 = 34;

    const DWMWCP_DONOTROUND: u32 = 1;
    const DWMWCP_ROUND: u32 = 2;

    // COLORREF 格式：0x00BBGGRR
    const BORDER_COLOR_DARK: u32 = 0x002E_2623; // #23262e
    const BORDER_COLOR_LIGHT: u32 = 0x00E2_DAD5; // #d5dae2

    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(
            hwnd: *mut c_void,
            dw_attribute: u32,
            pv_attribute: *const c_void,
            cb_attribute: u32,
        ) -> i32;
    }

    pub fn apply_corners(window: &Window, rounded: bool) {
        if let Ok(hwnd) = window.hwnd() {
            let pref: u32 = if rounded {
                DWMWCP_ROUND
            } else {
                DWMWCP_DONOTROUND
            };
            unsafe {
                let _ = DwmSetWindowAttribute(
                    hwnd.0,
                    DWMWA_WINDOW_CORNER_PREFERENCE,
                    (&pref as *const u32).cast::<c_void>(),
                    core::mem::size_of::<u32>() as u32,
                );
            }
        }
    }

    pub fn apply_theme_border(window: &Window, dark: bool) {
        if let Ok(hwnd) = window.hwnd() {
            let dark_mode: i32 = if dark { 1 } else { 0 };
            let border_color: u32 = if dark {
                BORDER_COLOR_DARK
            } else {
                BORDER_COLOR_LIGHT
            };
            unsafe {
                let _ = DwmSetWindowAttribute(
                    hwnd.0,
                    DWMWA_USE_IMMERSIVE_DARK_MODE,
                    (&dark_mode as *const i32).cast::<c_void>(),
                    core::mem::size_of::<i32>() as u32,
                );
                let _ = DwmSetWindowAttribute(
                    hwnd.0,
                    DWMWA_BORDER_COLOR,
                    (&border_color as *const u32).cast::<c_void>(),
                    core::mem::size_of::<u32>() as u32,
                );
            }
        }
    }
}

pub fn apply_win11_corners(window: &Window, rounded: bool) {
    #[cfg(target_os = "windows")]
    imp::apply_corners(window, rounded);
    #[cfg(not(target_os = "windows"))]
    let _ = (window, rounded);
}

pub fn apply_win11_theme_border(window: &Window, dark: bool) {
    #[cfg(target_os = "windows")]
    imp::apply_theme_border(window, dark);
    #[cfg(not(target_os = "windows"))]
    let _ = (window, dark);
}

pub fn sync_win11_corners(window: &Window) {
    let flat = window.is_maximized().unwrap_or(false) || window.is_fullscreen().unwrap_or(false);
    apply_win11_corners(window, !flat);
}
