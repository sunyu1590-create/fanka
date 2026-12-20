use std::{
    fs::File,
    io::{BufReader, Read},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Mutex,
    },
};
use sha2::{Digest, Sha256};
use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    utils::config::Color,
    webview::{DownloadEvent, NewWindowResponse},
    AppHandle, Manager, State, Theme, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;
use url::Url;

const HOME_URL: &str = "https://moonclean.shop/";
const APPS_URL: &str = "https://moonclean.shop/apps";
const DESKTOP_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 HEIKA-Desktop/0.2.0";

struct DesktopState {
    dnd: AtomicBool,
    unread: AtomicU32,
    zoom_pct: AtomicU32,
    base_icon: Mutex<Option<Vec<u8>>>,
    base_icon_dims: Mutex<(u32, u32)>,
    last_download: Mutex<Option<PathBuf>>,
}

const INIT_BRIDGE_SCRIPT: &str = r#"
(() => {
  if (window.__HEIKA_DESKTOP_INIT__) return;
  window.__HEIKA_DESKTOP_INIT__ = true;

  const invoke = (cmd, args) => {
    try {
      const api = window.__TAURI_INTERNALS__;
      if (api && typeof api.invoke === "function") return api.invoke(cmd, args || {});
    } catch {}
    return Promise.resolve();
  };

  // 1. 实时同步网页深浅色主题到 Windows 10/11 原生标题栏与背景底色
  let lastTheme = "";
  const syncTheme = () => {
    const theme = document.documentElement?.dataset?.theme || "dark";
    if (theme === lastTheme) return;
    lastTheme = theme;
    void invoke("set_window_theme", { dark: theme !== "light" });
  };
  if (document.documentElement) {
    syncTheme();
    new MutationObserver(syncTheme).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      syncTheme();
      new MutationObserver(syncTheme).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    });
  }

  // 2. 轻量监听标题未读数字（如 "(3) HEIKA"）同步托盘角标与原生通知
  let lastUnread = -1;
  const syncUnread = () => {
    const match = /^\((\d+)\)/.exec(document.title || "");
    const badgeNode = document.querySelector("[data-unread-count], .nav-badge, .inbox-badge");
    let count = match ? Number(match[1]) : 0;
    if (!count && badgeNode) {
      const n = parseInt((badgeNode.textContent || "").trim(), 10);
      if (Number.isFinite(n) && n > 0) count = n;
    }
    if (count !== lastUnread) {
      lastUnread = count;
      void invoke("set_unread_count", { count });
    }
  };
  window.addEventListener("load", () => {
    syncUnread();
    const titleEl = document.querySelector("title");
    if (titleEl) {
      new MutationObserver(syncUnread).observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
    window.setInterval(syncUnread, 15000);
  });

  // 3. 快捷键：F5/Ctrl+R 刷新、Alt+左右前进后退、Ctrl+=/-/0 缩放
  window.addEventListener("keydown", (event) => {
    if (event.key === "F5" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "r")) {
      event.preventDefault();
      window.location.reload();
    } else if (event.altKey && event.key === "ArrowLeft") {
      event.preventDefault();
      window.history.back();
    } else if (event.altKey && event.key === "ArrowRight") {
      event.preventDefault();
      window.history.forward();
    } else if ((event.ctrlKey || event.metaKey) && (event.key === "=" || event.key === "+")) {
      event.preventDefault();
      void invoke("adjust_zoom", { delta: 10 });
    } else if ((event.ctrlKey || event.metaKey) && event.key === "-") {
      event.preventDefault();
      void invoke("adjust_zoom", { delta: -10 });
    } else if ((event.ctrlKey || event.metaKey) && event.key === "0") {
      event.preventDefault();
      void invoke("adjust_zoom", { delta: 0 });
    }
  });

  // 4. 断网友好悬浮条：离线提示，网络恢复自动刷新重连
  const mountOfflineBar = () => {
    if (document.getElementById("heika-desktop-offline")) return;
    const bar = document.createElement("div");
    bar.id = "heika-desktop-offline";
    bar.textContent = "网络已断开，恢复后将自动重连…";
    bar.style.cssText = "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:99999;padding:7px 16px;border-radius:999px;background:rgba(16,17,21,.92);border:1px solid rgba(212,175,55,.45);color:#f3d99b;font-size:12.5px;box-shadow:0 8px 24px rgba(0,0,0,.45);pointer-events:none;";
    document.body?.appendChild(bar);
  };
  const unmountOfflineBar = () => {
    document.getElementById("heika-desktop-offline")?.remove();
  };
  window.addEventListener("offline", mountOfflineBar);
  window.addEventListener("online", () => {
    unmountOfflineBar();
    window.location.reload();
  });
})();
"#;

fn is_internal_url(url: &Url) -> bool {
    match url.scheme() {
        "about" | "data" | "blob" | "tauri" => true,
        "http" | "https" => {
            let host = url.host_str().unwrap_or("").to_ascii_lowercase();
            host == "moonclean.shop"
                || host.ends_with(".moonclean.shop")
                || host == "154.40.44.120"
                || host.ends_with(".supabase.co")
        }
        _ => false,
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or(false);
        let minimized = window.is_minimized().unwrap_or(false);
        let focused = window.is_focused().unwrap_or(false);
        if visible && !minimized && focused {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }
}

fn navigate_main(app: &AppHandle, target: &str) {
    if let Some(window) = app.get_webview_window("main") {
        if let Ok(parsed) = target.parse::<Url>() {
            let _ = window.navigate(parsed);
        }
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn make_badged_icon(rgba: &[u8], width: u32, height: u32) -> Image<'static> {
    let mut buf = rgba.to_vec();
    let r = (width.min(height) as f32 * 0.22).max(4.0);
    let cx = width as f32 - r - 1.0;
    let cy = r + 1.0;
    for y in 0..height {
        for x in 0..width {
            let dx = x as f32 - cx;
            let dy = y as f32 - cy;
            let dist = (dx * dx + dy * dy).sqrt();
            let idx = ((y * width + x) * 4) as usize;
            if idx + 3 >= buf.len() {
                continue;
            }
            if dist <= r - 0.8 {
                // 醒目暖红圆点 + 微白描边
                buf[idx] = 239;
                buf[idx + 1] = 68;
                buf[idx + 2] = 68;
                buf[idx + 3] = 255;
            } else if dist <= r + 0.8 {
                buf[idx] = 255;
                buf[idx + 1] = 255;
                buf[idx + 2] = 255;
                buf[idx + 3] = 255;
            }
        }
    }
    Image::new_owned(buf, width, height)
}

fn compute_file_sha256(path: &PathBuf) -> Option<String> {
    let file = File::open(path).ok()?;
    let mut reader = BufReader::new(file);
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = reader.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    Some(digest.iter().map(|b| format!("{:02x}", b)).collect())
}

#[tauri::command]
fn set_window_theme(app: AppHandle, dark: bool) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_theme(Some(if dark { Theme::Dark } else { Theme::Light }));
        let _ = window.set_background_color(Some(if dark {
            Color(0x10, 0x11, 0x15, 0xFF)
        } else {
            Color(0xF6, 0xF5, 0xF1, 0xFF)
        }));
    }
}

#[tauri::command]
fn adjust_zoom(app: AppHandle, state: State<DesktopState>, delta: i32) {
    let next = if delta == 0 {
        100
    } else {
        let cur = state.zoom_pct.load(Ordering::Relaxed) as i32;
        (cur + delta).clamp(60, 180) as u32
    };
    state.zoom_pct.store(next, Ordering::Relaxed);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_zoom(next as f64 / 100.0);
    }
}

#[tauri::command]
fn set_unread_count(app: AppHandle, state: State<DesktopState>, count: u32) {
    let prev = state.unread.swap(count, Ordering::Relaxed);
    if let Some(tray) = app.tray_by_id("heika-tray") {
        let tooltip = if count > 0 {
            format!("HEIKA 黑卡 ({} 条未读)", count)
        } else {
            "HEIKA 黑卡".to_string()
        };
        let _ = tray.set_tooltip(Some(tooltip));
        let rgba_opt = state.base_icon.lock().ok().and_then(|g| g.clone());
        let (w, h) = state.base_icon_dims.lock().ok().map(|g| *g).unwrap_or((0, 0));
        if let Some(rgba) = rgba_opt {
            if w > 0 && h > 0 {
                let icon = if count > 0 {
                    make_badged_icon(&rgba, w, h)
                } else {
                    Image::new_owned(rgba, w, h)
                };
                let _ = tray.set_icon(Some(icon));
            }
        }
    }
    if count > prev && !state.dnd.load(Ordering::Relaxed) {
        let focused = app
            .get_webview_window("main")
            .and_then(|w| w.is_focused().ok())
            .unwrap_or(false);
        if !focused {
            let _ = app
                .notification()
                .builder()
                .title("HEIKA 黑卡")
                .body(format!("你有 {} 条未读消息", count))
                .show();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_minimized = std::env::args().any(|arg| arg == "--minimized");

    tauri::Builder::default()
        .manage(DesktopState {
            dnd: AtomicBool::new(false),
            unread: AtomicU32::new(0),
            zoom_pct: AtomicU32::new(100),
            base_icon: Mutex::new(None),
            base_icon_dims: Mutex::new((0, 0)),
            last_download: Mutex::new(None),
        })
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed
                        && shortcut.matches(Modifiers::CONTROL | Modifiers::SHIFT, Code::KeyH)
                    {
                        toggle_main_window(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .invoke_handler(tauri::generate_handler![
            set_window_theme,
            adjust_zoom,
            set_unread_count
        ])
        .setup(move |app| {
            let handle = app.handle();

            // 缓存基础图标像素用于动态渲染未读红点
            if let Some(icon) = app.default_window_icon() {
                let state = app.state::<DesktopState>();
                if let Ok(mut g) = state.base_icon.lock() {
                    *g = Some(icon.rgba().to_vec());
                }
                if let Ok(mut d) = state.base_icon_dims.lock() {
                    *d = (icon.width(), icon.height());
                };
            }

            // 注册全局快捷键 Ctrl+Shift+H 随时唤起/隐藏黑卡
            let toggle_shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyH);
            let _ = app.global_shortcut().register(toggle_shortcut);

            // 构建主窗口：原生 Win10/11 标题栏 + 深浅色同步 + 快捷键 + 下载校验
            let nav_handle = handle.clone();
            let new_win_handle = handle.clone();
            let dl_handle = handle.clone();
            let start_url: Url = HOME_URL.parse().expect("valid HOME_URL");
            let main_win = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(start_url))
                .title("HEIKA 黑卡")
                .inner_size(1280.0, 820.0)
                .min_inner_size(960.0, 640.0)
                .center()
                .resizable(true)
                .decorations(true)
                .visible(!start_minimized)
                .background_color(Color(0x10, 0x11, 0x15, 0xFF))
                .user_agent(DESKTOP_UA)
                .initialization_script(INIT_BRIDGE_SCRIPT)
                .on_navigation(move |url| {
                    if is_internal_url(url) {
                        true
                    } else {
                        let _ = nav_handle.opener().open_url(url.as_str(), None::<&str>);
                        false
                    }
                })
                .on_new_window(move |url, _features| {
                    if is_internal_url(&url) {
                        if let Some(w) = new_win_handle.get_webview_window("main") {
                            let _ = w.navigate(url);
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    } else {
                        let _ = new_win_handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .on_download(move |_webview, event| {
                    if let DownloadEvent::Finished { path: Some(file_path), success: true, .. } = event {
                        let notify_handle = dl_handle.clone();
                        let saved_path = file_path.clone();
                        if let Ok(mut last) = notify_handle.state::<DesktopState>().last_download.lock() {
                            *last = Some(saved_path.clone());
                        }
                        std::thread::spawn(move || {
                            let name = saved_path
                                .file_name()
                                .map(|n| n.to_string_lossy().to_string())
                                .unwrap_or_else(|| "文件".to_string());
                            let short_sha = compute_file_sha256(&saved_path)
                                .map(|s| format!("SHA-256: {}…", &s[..12]))
                                .unwrap_or_else(|| "已保存至下载目录".to_string());
                            let dnd = notify_handle
                                .state::<DesktopState>()
                                .dnd
                                .load(Ordering::Relaxed);
                            if !dnd {
                                let _ = notify_handle
                                    .notification()
                                    .builder()
                                    .title("HEIKA 下载完成")
                                    .body(format!("{}\n{}", name, short_sha))
                                    .show();
                            }
                        });
                    }
                    true
                })
                .build()?;

            if let Some(icon) = app.default_window_icon() {
                let _ = main_win.set_icon(icon.clone());
            }

            // 托盘右键菜单
            let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
            let show_item = MenuItem::with_id(handle, "show", "显示黑卡 (Ctrl+Shift+H)", true, None::<&str>)?;
            let home_item = MenuItem::with_id(handle, "home", "打开首页", true, None::<&str>)?;
            let apps_item = MenuItem::with_id(handle, "apps", "应用中心", true, None::<&str>)?;
            let back_item = MenuItem::with_id(handle, "back", "返回上一页", true, None::<&str>)?;
            let reload_item = MenuItem::with_id(handle, "reload", "刷新页面", true, None::<&str>)?;
            let open_dl_item = MenuItem::with_id(handle, "open_dl", "打开最近下载位置", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(handle)?;
            let autostart_item = CheckMenuItem::with_id(
                handle,
                "autostart",
                "开机自动启动（静默）",
                true,
                autostart_enabled,
                None::<&str>,
            )?;
            let dnd_item = CheckMenuItem::with_id(
                handle,
                "dnd",
                "消息免打扰",
                true,
                false,
                None::<&str>,
            )?;
            let sep2 = PredefinedMenuItem::separator(handle)?;
            let quit_item = MenuItem::with_id(handle, "quit", "退出黑卡", true, None::<&str>)?;
            let menu = Menu::with_items(
                handle,
                &[
                    &show_item,
                    &home_item,
                    &apps_item,
                    &back_item,
                    &reload_item,
                    &open_dl_item,
                    &sep1,
                    &autostart_item,
                    &dnd_item,
                    &sep2,
                    &quit_item,
                ],
            )?;

            let autostart_ref = autostart_item.clone();
            let dnd_ref = dnd_item.clone();
            let mut tray = TrayIconBuilder::with_id("heika-tray")
                .menu(&menu)
                .tooltip("HEIKA 黑卡")
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, event| match event.id().as_ref() {
                    "show" => show_main_window(app),
                    "home" => navigate_main(app, HOME_URL),
                    "apps" => navigate_main(app, APPS_URL),
                    "back" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.eval("window.history.back()");
                        }
                    }
                    "reload" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.eval("window.location.reload()");
                        }
                    }
                    "open_dl" => {
                        let last = app
                            .state::<DesktopState>()
                            .last_download
                            .lock()
                            .ok()
                            .and_then(|g| g.clone());
                        if let Some(p) = last {
                            let _ = app.opener().reveal_item_in_dir(p);
                        } else if let Ok(dir) = app.path().download_dir() {
                            let _ = app.opener().open_path(dir.to_string_lossy().to_string(), None::<&str>);
                        }
                    }
                    "autostart" => {
                        let enabled = app.autolaunch().is_enabled().unwrap_or(false);
                        let res = if enabled {
                            app.autolaunch().disable()
                        } else {
                            app.autolaunch().enable()
                        };
                        if res.is_ok() {
                            let _ = autostart_ref.set_checked(!enabled);
                        }
                    }
                    "dnd" => {
                        let state = app.state::<DesktopState>();
                        let next = !state.dnd.load(Ordering::Relaxed);
                        state.dnd.store(next, Ordering::Relaxed);
                        let _ = dnd_ref.set_checked(next);
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            // 点击右上角关闭按钮时缩小到右下角托盘常驻，不退出进程
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running HEIKA desktop application");
}
