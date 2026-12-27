mod nav;
mod updater;
mod win11;

use nav::{
    filename_from_url, is_internal_url, is_likely_download_url, nav_section_from_url,
    normalize_nav_section, section_to_url, APPS_URL, ATLAS_URL, DISCOVER_URL, GACHA_URL, HOME_URL,
    MESSAGES_URL, VIDEOS_URL,
};
use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Mutex,
    },
    time::Duration,
};
use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    utils::config::Color,
    webview::{DownloadEvent, NewWindowResponse, PageLoadEvent, WebviewBuilder},
    window::WindowBuilder,
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Rect, State, Theme, Webview, WebviewUrl,
    Window, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;
use updater::{
    compute_file_sha256, download_and_verify_installer, fetch_remote_release, is_newer_release,
    launch_installer, load_persisted_state, now_ms, probe_site_reachable, save_persisted_state,
    PersistedState, WindowsRelease, APP_CODE, APP_VERSION, AUTO_CHECK_INTERVAL_MS,
};
use url::Url;
use win11::{apply_win11_corners, apply_win11_theme_border, sync_win11_corners};

const TITLEBAR_HEIGHT_LOGICAL: f64 = 38.0;
const DESKTOP_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 HEIKA-Desktop/0.4.2";
const MAX_RECENT_DOWNLOADS: usize = 5;

#[derive(Debug, Clone, serde::Serialize)]
struct DownloadEntry {
    filename: String,
    path: Option<String>,
    success: bool,
    timestamp_ms: u64,
}

struct DesktopState {
    dnd: AtomicBool,
    unread: AtomicU32,
    pinned: AtomicBool,
    is_dark: AtomicBool,
    checking_update: AtomicBool,
    downloading_update: AtomicBool,
    persisted: Mutex<PersistedState>,
    pending_update: Mutex<Option<WindowsRelease>>,
    base_icon: Mutex<Option<Vec<u8>>>,
    base_icon_dims: Mutex<(u32, u32)>,
    last_download: Mutex<Option<PathBuf>>,
    recent_downloads: Mutex<Vec<DownloadEntry>>,
    pin_menu: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
}

const INIT_BRIDGE_SCRIPT: &str = r#"
(() => {
  if (window.__HEIKA_DESKTOP_INIT__) return;
  window.__HEIKA_DESKTOP_INIT__ = true;

  // 0. 暴露桌面端只读运行标识，便于站点按需适配
  try {
    Object.defineProperty(window, "__HEIKA_DESKTOP__", {
      value: Object.freeze({ version: "0.4.2", code: 402, platform: "windows", frameless: true }),
      writable: false,
      configurable: false,
    });
  } catch {}

  const invoke = (cmd, args) => {
    try {
      const api = window.__TAURI_INTERNALS__;
      if (api && typeof api.invoke === "function") return api.invoke(cmd, args || {});
    } catch {}
    return Promise.resolve();
  };

  // 1. 实时同步网页深浅色主题到原生窗口与自绘无边框标题栏
  let lastTheme = "";
  const syncTheme = () => {
    const theme = document.documentElement?.dataset?.theme || "dark";
    if (theme === lastTheme) return;
    lastTheme = theme;
    void invoke("set_window_theme", { dark: theme !== "light" });
  };
  const observeTheme = () => {
    if (!document.documentElement) return;
    syncTheme();
    new MutationObserver(syncTheme).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  };
  if (document.documentElement) {
    observeTheme();
  } else {
    document.addEventListener("DOMContentLoaded", observeTheme);
  }

  // 2. 修复未读数同步：兼容网页端真实的 .unread-badge（解析 aria-label）、标题 (N) 与旧选择器
  let lastUnread = -1;
  let unreadTimer = 0;
  const parseUnreadNumber = (node) => {
    if (!node) return 0;
    const aria = node.getAttribute("aria-label") || "";
    const ariaMatch = /(\d+)/.exec(aria);
    if (ariaMatch) {
      const n = parseInt(ariaMatch[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    const text = (node.textContent || "").trim();
    const textMatch = /(\d+)/.exec(text);
    if (textMatch) {
      const n = parseInt(textMatch[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 0;
  };
  const syncUnread = () => {
    const titleMatch = /^\((\d+)\)/.exec(document.title || "");
    let count = titleMatch ? Number(titleMatch[1]) : 0;
    if (!count) {
      const badges = document.querySelectorAll(".unread-badge, [data-unread-count], .nav-badge, .inbox-badge");
      let maxVal = 0;
      badges.forEach((node) => {
        const val = parseUnreadNumber(node);
        if (val > maxVal) maxVal = val;
      });
      count = maxVal;
    }
    const webNotifGranted =
      typeof Notification !== "undefined" && Notification.permission === "granted";
    if (count !== lastUnread) {
      lastUnread = count;
      void invoke("set_unread_count", { count, webNotifGranted });
    }
  };
  const scheduleUnread = () => {
    window.clearTimeout(unreadTimer);
    unreadTimer = window.setTimeout(syncUnread, 260);
  };

  // 3. 同步当前页面模块高亮给顶部自绘标题栏
  let lastNavHref = "";
  let explicitSection = "";
  let explicitHref = "";
  const syncRoute = (force = false) => {
    const href = window.location.href;
    const isPlainHome = window.location.pathname === "/" && !window.location.search;
    if (!force && href === lastNavHref) {
      if (!(isPlainHome && explicitSection && explicitSection !== "home" && explicitHref !== href)) {
        return;
      }
    }
    // 当前 URL 与 Web 主动上报的 heika:desktop-nav 一致时，保留精确 tab，避免被轮询覆盖
    if (!force && explicitSection && href === explicitHref) {
      lastNavHref = href;
      return;
    }
    lastNavHref = href;
    if (href !== explicitHref) {
      explicitSection = "";
      explicitHref = "";
    }
    void invoke("report_nav_url", { url: href });
  };
  const patchHistory = () => {
    const wrap = (fn) => function (...args) {
      const res = fn.apply(this, args);
      explicitSection = "";
      explicitHref = "";
      lastNavHref = "";
      window.setTimeout(() => syncRoute(false), 40);
      window.setTimeout(scheduleUnread, 120);
      return res;
    };
    try {
      history.pushState = wrap(history.pushState);
      history.replaceState = wrap(history.replaceState);
    } catch {}
    window.addEventListener("popstate", () => {
      explicitSection = "";
      explicitHref = "";
      lastNavHref = "";
      syncRoute(false);
      scheduleUnread();
    });
    window.addEventListener("hashchange", () => {
      explicitSection = "";
      explicitHref = "";
      lastNavHref = "";
      syncRoute(false);
    });
    window.addEventListener("heika:desktop-nav", (event) => {
      const detail = event && event.detail;
      const raw = typeof detail === "string" ? detail : (detail && (detail.section || detail.tab)) || "";
      const section = String(raw).trim().toLowerCase();
      if (!section) return;
      explicitSection = section;
      explicitHref = window.location.href;
      // 回到根路径时清除 lastNavHref，避免后续首页同步被去重吞掉
      lastNavHref = section === "home" ? "" : explicitHref;
      void invoke("report_nav_section", { section });
    });
  };
  patchHistory();

  window.addEventListener("load", () => {
    syncRoute();
    syncUnread();
    const titleEl = document.querySelector("title");
    if (titleEl) {
      new MutationObserver(scheduleUnread).observe(titleEl, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
    if (document.body) {
      new MutationObserver(scheduleUnread).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["aria-label"],
      });
    }
    window.setInterval(syncUnread, 10000);
    window.setInterval(() => syncRoute(false), 2000);
  });

  // 4. 快捷键：F5/Ctrl+R 刷新、Ctrl+Shift+R 清缓存强刷、Ctrl+K 搜索、Esc 退出窗口全屏、Alt+左右前进后退、Ctrl+=/-/0 缩放
  window.addEventListener("keydown", (event) => {
    const ctrl = event.ctrlKey || event.metaKey;
    const key = (event.key || "").toLowerCase();
    if (event.key === "F11") {
      event.preventDefault();
      void invoke("toggle_fullscreen");
    } else if (event.key === "Escape") {
      // 仅在非网页元素全屏且未被弹窗拦截时退出桌面窗口全屏，避免吞掉模态框 Escape
      if (!document.fullscreenElement) {
        window.setTimeout(() => {
          if (
            !event.defaultPrevented &&
            !document.querySelector('[role="dialog"], dialog[open], .modal.open')
          ) {
            void invoke("exit_fullscreen_if_active");
          }
        }, 0);
      }
    } else if (ctrl && !event.shiftKey && key === "k") {
      event.preventDefault();
      const input = document.querySelector(
        'input[type="search"], input[placeholder*="搜索"], input[aria-label*="搜索"]'
      );
      if (input && typeof input.focus === "function") {
        input.focus();
        if (typeof input.select === "function") input.select();
      } else {
        const trigger = document.querySelector(
          'button[aria-label*="搜索"], a[href="/topics"], a[href*="/search"]'
        );
        if (trigger && typeof trigger.click === "function") {
          trigger.click();
        } else {
          window.location.href = "/topics";
        }
      }
    } else if (ctrl && event.shiftKey && key === "r") {
      event.preventDefault();
      void invoke("request_clear_cache");
    } else if (event.key === "F5" || (ctrl && key === "r")) {
      event.preventDefault();
      window.location.reload();
    } else if (event.altKey && event.key === "ArrowLeft") {
      event.preventDefault();
      window.history.back();
    } else if (event.altKey && event.key === "ArrowRight") {
      event.preventDefault();
      window.history.forward();
    } else if (ctrl && (event.key === "=" || event.key === "+")) {
      event.preventDefault();
      void invoke("adjust_zoom", { delta: 10 });
    } else if (ctrl && event.key === "-") {
      event.preventDefault();
      void invoke("adjust_zoom", { delta: -10 });
    } else if (ctrl && event.key === "0") {
      event.preventDefault();
      void invoke("adjust_zoom", { delta: 0 });
    }
  });

  // 4b. 鼠标侧键（后退/前进）
  window.addEventListener("mouseup", (event) => {
    if (event.button === 3) {
      event.preventDefault();
      window.history.back();
    } else if (event.button === 4) {
      event.preventDefault();
      window.history.forward();
    }
  });

  // 5. 断网与恢复改为温和通知标题栏，不再强刷页面丢草稿或视频进度
  window.addEventListener("offline", () => {
    void invoke("report_network_state", { state: "offline" });
  });
  window.addEventListener("online", () => {
    void invoke("report_network_state", { state: "online_recovered" });
  });

  // 6. 暴露受控清缓存函数供 Rust 侧触发（清除 CacheStorage + 注销 SW，保留登录态）
  window.__HEIKA_CLEAR_CACHE__ = async () => {
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
      if ("caches" in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
      }
    } catch {}
    window.location.replace(window.location.origin + window.location.pathname + window.location.search);
  };
})();
"#;

fn record_download(app: &AppHandle, filename: String, path: Option<PathBuf>, success: bool) {
    let st = app.state::<DesktopState>();
    if success {
        if let Some(ref p) = path {
            if let Ok(mut last) = st.last_download.lock() {
                *last = Some(p.clone());
            }
        }
    }
    let entry = DownloadEntry {
        filename,
        path: path.map(|p| p.to_string_lossy().to_string()),
        success,
        timestamp_ms: now_ms(),
    };
    if let Ok(mut list) = st.recent_downloads.lock() {
        list.insert(0, entry);
        list.truncate(MAX_RECENT_DOWNLOADS);
    };
}

fn open_last_download_location(app: &AppHandle) {
    let last = app
        .state::<DesktopState>()
        .last_download
        .lock()
        .ok()
        .and_then(|g| g.clone());
    if let Some(p) = last.filter(|p| p.exists()) {
        let _ = app.opener().reveal_item_in_dir(p);
    } else if let Ok(dir) = app.path().download_dir() {
        let _ = app
            .opener()
            .open_path(dir.to_string_lossy().to_string(), None::<&str>);
    }
}

fn ensure_titlebar(webview: &Webview) -> Result<(), String> {
    if webview.label() == "titlebar" {
        Ok(())
    } else {
        Err("unauthorized caller".to_string())
    }
}

fn push_titlebar(app: &AppHandle, patch: serde_json::Value) {
    let Some(bar) = app.get_webview("titlebar") else {
        return;
    };
    if let Ok(json) = serde_json::to_string(&patch) {
        let js = format!(
            "if (window.__HEIKA_BAR__) window.__HEIKA_BAR__.update({});",
            json
        );
        let _ = bar.eval(&js);
    }
}

fn layout_children(window: &Window) {
    let Ok(size) = window.inner_size() else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let fullscreen = window.is_fullscreen().unwrap_or(false);
    let bar_h = if fullscreen {
        0u32
    } else {
        (TITLEBAR_HEIGHT_LOGICAL * scale).round().max(1.0) as u32
    };
    let width = size.width.max(1);
    let bar_h_clamped = bar_h.min(size.height);
    let content_h = size.height.saturating_sub(bar_h_clamped).max(1);

    if let Some(bar) = window.get_webview("titlebar") {
        let _ = bar.set_bounds(Rect {
            position: PhysicalPosition::new(0, 0).into(),
            size: PhysicalSize::new(width, bar_h_clamped.max(1)).into(),
        });
        if fullscreen {
            let _ = bar.hide();
        } else {
            let _ = bar.show();
        }
    }
    if let Some(content) = window.get_webview("content") {
        let _ = content.set_bounds(Rect {
            position: PhysicalPosition::new(0, bar_h_clamped as i32).into(),
            size: PhysicalSize::new(width, content_h).into(),
        });
    }
}

fn sync_window_chrome_state(app: &AppHandle) {
    let Some(win) = app.get_window("main") else {
        return;
    };
    let maximized = win.is_maximized().unwrap_or(false);
    let fullscreen = win.is_fullscreen().unwrap_or(false);
    let focused = win.is_focused().unwrap_or(true);
    apply_win11_corners(&win, !(maximized || fullscreen));
    push_titlebar(
        app,
        serde_json::json!({
            "maximized": maximized,
            "focused": focused,
        }),
    );
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        layout_children(&window);
        sync_window_chrome_state(app);
    }
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(window) = app.get_window("main") {
        let visible = window.is_visible().unwrap_or(false);
        let minimized = window.is_minimized().unwrap_or(false);
        let focused = window.is_focused().unwrap_or(false);
        if visible && !minimized && focused {
            let _ = window.hide();
        } else {
            show_main_window(app);
        }
    }
}

fn navigate_main(app: &AppHandle, target: &str) {
    if let Some(content) = app.get_webview("content") {
        if let Ok(parsed) = target.parse::<Url>() {
            let _ = content.navigate(parsed);
        }
    }
    push_titlebar(
        app,
        serde_json::json!({
            "activeNav": nav_section_from_url(target),
            "network": "online",
        }),
    );
    show_main_window(app);
}

fn trigger_clear_cache(app: &AppHandle) {
    if let Some(content) = app.get_webview("content") {
        let is_remote = content
            .url()
            .ok()
            .map(|u| u.host_str().unwrap_or("").ends_with("heika.cloud"))
            .unwrap_or(false);
        if is_remote {
            let _ = content.eval(
                "if (window.__HEIKA_CLEAR_CACHE__) { void window.__HEIKA_CLEAR_CACHE__(); } else { window.location.reload(); }",
            );
        } else if let Ok(parsed) = HOME_URL.parse::<Url>() {
            let _ = content.navigate(parsed);
        }
    }
    push_titlebar(
        app,
        serde_json::json!({
            "toast": { "text": "已清理网页缓存并刷新（保留登录）", "kind": "ok" },
            "network": "online",
        }),
    );
}

fn toggle_pin_state(app: &AppHandle) {
    let state = app.state::<DesktopState>();
    let next = !state.pinned.load(Ordering::Relaxed);
    state.pinned.store(next, Ordering::Relaxed);
    if let Some(win) = app.get_window("main") {
        let _ = win.set_always_on_top(next);
    }
    if let Ok(guard) = state.pin_menu.lock() {
        if let Some(item) = guard.as_ref() {
            let _ = item.set_checked(next);
        }
    }
    push_titlebar(
        app,
        serde_json::json!({
            "pinned": next,
            "toast": { "text": if next { "已置顶窗口" } else { "已取消置顶" }, "kind": "info" },
        }),
    );
}

fn spawn_update_check(app: AppHandle, manual: bool) {
    let state = app.state::<DesktopState>();
    if state.checking_update.swap(true, Ordering::Relaxed) {
        return;
    }
    push_titlebar(&app, serde_json::json!({ "checkingUpdate": true }));

    std::thread::spawn(move || {
        let res = fetch_remote_release();
        let st = app.state::<DesktopState>();
        st.checking_update.store(false, Ordering::Relaxed);

        if let Ok(mut p) = st.persisted.lock() {
            p.last_update_check_ms = now_ms();
            save_persisted_state(&app, &p);
        }

        match res {
            Ok(Some(release)) if is_newer_release(&release) => {
                let is_dismissed = st
                    .persisted
                    .lock()
                    .ok()
                    .map(|p| {
                        (release.code > 0 && p.dismissed_code == release.code)
                            || (!p.dismissed_version.is_empty()
                                && p.dismissed_version == release.version)
                    })
                    .unwrap_or(false);
                if let Ok(mut pending) = st.pending_update.lock() {
                    *pending = Some(release.clone());
                }
                if manual || !is_dismissed {
                    push_titlebar(
                        &app,
                        serde_json::json!({
                            "checkingUpdate": false,
                            "update": { "version": release.version, "code": release.code, "downloading": false },
                        }),
                    );
                    if !manual && !st.dnd.load(Ordering::Relaxed) {
                        let summary = release
                            .notes
                            .first()
                            .cloned()
                            .unwrap_or_else(|| "点击窗口顶部「立即更新」下载并校验安装".to_string());
                        let _ = app
                            .notification()
                            .builder()
                            .title(format!("发现 HEIKA 新版本 v{}", release.version))
                            .body(summary)
                            .show();
                    }
                } else {
                    push_titlebar(&app, serde_json::json!({ "checkingUpdate": false }));
                }
            }
            Ok(_) => {
                push_titlebar(
                    &app,
                    serde_json::json!({
                        "checkingUpdate": false,
                        "update": serde_json::Value::Null,
                        "toast": if manual {
                            serde_json::json!({ "text": format!("已是最新版本 v{}", APP_VERSION), "kind": "ok" })
                        } else {
                            serde_json::Value::Null
                        }
                    }),
                );
            }
            Err(err) => {
                push_titlebar(
                    &app,
                    serde_json::json!({
                        "checkingUpdate": false,
                        "toast": if manual {
                            serde_json::json!({ "text": err, "kind": "warn" })
                        } else {
                            serde_json::Value::Null
                        }
                    }),
                );
            }
        }
    });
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

#[tauri::command]
fn set_window_theme(app: AppHandle, state: State<DesktopState>, dark: bool) {
    state.is_dark.store(dark, Ordering::Relaxed);
    let bg = if dark {
        Color(0x07, 0x07, 0x09, 0xFF)
    } else {
        Color(0xF5, 0xF4, 0xF0, 0xFF)
    };
    if let Some(window) = app.get_window("main") {
        let _ = window.set_theme(Some(if dark { Theme::Dark } else { Theme::Light }));
        let _ = window.set_background_color(Some(bg));
        apply_win11_theme_border(&window, dark);
    }
    if let Some(bar) = app.get_webview("titlebar") {
        let _ = bar.set_background_color(Some(bg));
    }
    if let Some(content) = app.get_webview("content") {
        let _ = content.set_background_color(Some(bg));
    }
    push_titlebar(
        &app,
        serde_json::json!({ "theme": if dark { "dark" } else { "light" } }),
    );
}

#[tauri::command]
fn adjust_zoom(app: AppHandle, state: State<DesktopState>, delta: i32) {
    let next = if delta == 0 {
        100
    } else {
        let cur = state
            .persisted
            .lock()
            .ok()
            .map(|p| p.zoom_pct as i32)
            .unwrap_or(100);
        (cur + delta).clamp(60, 180) as u32
    };
    if let Ok(mut p) = state.persisted.lock() {
        p.zoom_pct = next;
        save_persisted_state(&app, &p);
    }
    if let Some(content) = app.get_webview("content") {
        let _ = content.set_zoom(next as f64 / 100.0);
    }
    push_titlebar(&app, serde_json::json!({ "zoom": next }));
}

#[tauri::command]
fn set_unread_count(
    app: AppHandle,
    state: State<DesktopState>,
    count: u32,
    web_notif_granted: Option<bool>,
) {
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
    push_titlebar(&app, serde_json::json!({ "unread": count }));

    // 若网页端自身已获通知权限，避免桌面壳重复弹窗
    if count > prev
        && !state.dnd.load(Ordering::Relaxed)
        && web_notif_granted != Some(true)
    {
        let focused = app
            .get_window("main")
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

#[tauri::command]
fn report_nav_url(app: AppHandle, url: String) {
    push_titlebar(
        &app,
        serde_json::json!({
            "activeNav": nav_section_from_url(&url),
            "network": "online",
        }),
    );
}

#[tauri::command]
fn report_nav_section(section: String, app: AppHandle) {
    if let Some(active_nav) = normalize_nav_section(&section) {
        push_titlebar(
            &app,
            serde_json::json!({
                "activeNav": active_nav,
                "network": "online",
            }),
        );
    }
}

#[tauri::command]
fn report_network_state(app: AppHandle, state: String) {
    let val = if state == "offline" {
        "offline"
    } else if state == "online_recovered" {
        "online_recovered"
    } else {
        "online"
    };
    push_titlebar(&app, serde_json::json!({ "network": val }));
}

#[tauri::command]
fn toggle_fullscreen(app: AppHandle) {
    if let Some(win) = app.get_window("main") {
        let next = !win.is_fullscreen().unwrap_or(false);
        let _ = win.set_fullscreen(next);
        layout_children(&win);
        sync_window_chrome_state(&app);
    }
}

#[tauri::command]
fn exit_fullscreen_if_active(app: AppHandle) {
    if let Some(win) = app.get_window("main") {
        if win.is_fullscreen().unwrap_or(false) {
            let _ = win.set_fullscreen(false);
            layout_children(&win);
            sync_window_chrome_state(&app);
        }
    }
}

#[tauri::command]
fn open_last_download_folder(webview: Webview, app: AppHandle) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    open_last_download_location(&app);
    Ok(())
}

#[tauri::command]
fn request_clear_cache(app: AppHandle) {
    trigger_clear_cache(&app);
}

#[tauri::command]
fn titlebar_ready(app: AppHandle, state: State<DesktopState>) {
    let zoom = state
        .persisted
        .lock()
        .ok()
        .map(|p| p.zoom_pct)
        .unwrap_or(100);
    let pending = state
        .pending_update
        .lock()
        .ok()
        .and_then(|g| g.clone());
    let win = app.get_window("main");
    let maximized = win.as_ref().and_then(|w| w.is_maximized().ok()).unwrap_or(false);
    let focused = win.as_ref().and_then(|w| w.is_focused().ok()).unwrap_or(true);
    push_titlebar(
        &app,
        serde_json::json!({
            "version": APP_VERSION,
            "theme": if state.is_dark.load(Ordering::Relaxed) { "dark" } else { "light" },
            "zoom": zoom,
            "unread": state.unread.load(Ordering::Relaxed),
            "pinned": state.pinned.load(Ordering::Relaxed),
            "maximized": maximized,
            "focused": focused,
            "update": pending.map(|u| serde_json::json!({
                "version": u.version,
                "code": u.code,
                "downloading": state.downloading_update.load(Ordering::Relaxed),
            })),
        }),
    );
}

#[tauri::command]
fn window_start_drag(webview: Webview, app: AppHandle) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    if let Some(win) = app.get_window("main") {
        let _ = win.start_dragging();
    }
    Ok(())
}

#[tauri::command]
fn window_minimize(webview: Webview, app: AppHandle) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    if let Some(win) = app.get_window("main") {
        let _ = win.minimize();
    }
    Ok(())
}

#[tauri::command]
fn window_toggle_maximize(webview: Webview, app: AppHandle) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    if let Some(win) = app.get_window("main") {
        if win.is_maximized().unwrap_or(false) {
            let _ = win.unmaximize();
        } else {
            let _ = win.maximize();
        }
        layout_children(&win);
        sync_window_chrome_state(&app);
    }
    Ok(())
}

#[tauri::command]
fn window_hide(webview: Webview, app: AppHandle) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    if let Some(win) = app.get_window("main") {
        let _ = win.hide();
    }
    Ok(())
}

#[tauri::command]
fn window_toggle_pin(webview: Webview, app: AppHandle) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    toggle_pin_state(&app);
    Ok(())
}

#[tauri::command]
fn clear_cache_and_reload(webview: Webview, app: AppHandle) -> Result<(), String> {
    if webview.label() != "titlebar" && webview.label() != "content" {
        return Err("unauthorized caller".to_string());
    }
    trigger_clear_cache(&app);
    Ok(())
}

#[tauri::command]
fn navigate_content(webview: Webview, app: AppHandle, section: String) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    navigate_main(&app, section_to_url(&section));
    Ok(())
}

#[tauri::command]
fn content_go_back(webview: Webview, app: AppHandle) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    if let Some(c) = app.get_webview("content") {
        let _ = c.eval("window.history.back()");
    }
    Ok(())
}

#[tauri::command]
fn content_go_forward(webview: Webview, app: AppHandle) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    if let Some(c) = app.get_webview("content") {
        let _ = c.eval("window.history.forward()");
    }
    Ok(())
}

#[tauri::command]
fn content_reload(webview: Webview, app: AppHandle) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    if let Some(c) = app.get_webview("content") {
        let is_local = c
            .url()
            .ok()
            .map(|u| u.host_str().unwrap_or("") == "tauri.localhost")
            .unwrap_or(false);
        if is_local {
            if let Ok(parsed) = HOME_URL.parse::<Url>() {
                let _ = c.navigate(parsed);
            }
        } else {
            let _ = c.reload();
        }
    }
    push_titlebar(&app, serde_json::json!({ "network": "online" }));
    Ok(())
}

#[tauri::command]
fn check_for_updates(webview: Webview, app: AppHandle, manual: Option<bool>) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    spawn_update_check(app, manual.unwrap_or(true));
    Ok(())
}

#[tauri::command]
fn dismiss_update(webview: Webview, app: AppHandle, state: State<DesktopState>) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    if let Ok(mut pending) = state.pending_update.lock() {
        if let Some(rel) = pending.take() {
            if let Ok(mut p) = state.persisted.lock() {
                p.dismissed_version = rel.version;
                p.dismissed_code = rel.code;
                save_persisted_state(&app, &p);
            }
        }
    }
    push_titlebar(&app, serde_json::json!({ "update": serde_json::Value::Null }));
    Ok(())
}

#[tauri::command]
fn download_and_install_update(
    webview: Webview,
    app: AppHandle,
    state: State<DesktopState>,
) -> Result<(), String> {
    ensure_titlebar(&webview)?;
    let Some(release) = state.pending_update.lock().ok().and_then(|g| g.clone()) else {
        return Ok(());
    };
    if state.downloading_update.swap(true, Ordering::Relaxed) {
        return Ok(());
    }
    push_titlebar(
        &app,
        serde_json::json!({
            "update": { "version": release.version, "code": release.code, "downloading": true },
        }),
    );

    std::thread::spawn(move || {
        let dl_dir = app
            .path()
            .download_dir()
            .unwrap_or_else(|_| std::env::temp_dir());
        let res = download_and_verify_installer(&release, &dl_dir);
        let st = app.state::<DesktopState>();
        st.downloading_update.store(false, Ordering::Relaxed);

        match res {
            Ok(path) => {
                let name = path
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| release.file.clone());
                record_download(&app, name, Some(path.clone()), true);
                push_titlebar(
                    &app,
                    serde_json::json!({
                        "update": serde_json::Value::Null,
                        "toast": { "text": "校验通过，正在启动安装向导…", "kind": "ok" },
                    }),
                );
                let _ = launch_installer(&path);
            }
            Err(err) => {
                push_titlebar(
                    &app,
                    serde_json::json!({
                        "update": { "version": release.version, "code": release.code, "downloading": false },
                        "toast": { "text": err, "kind": "warn" },
                    }),
                );
            }
        }
    });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_minimized = std::env::args().any(|arg| arg == "--minimized");

    tauri::Builder::default()
        .manage(DesktopState {
            dnd: AtomicBool::new(false),
            unread: AtomicU32::new(0),
            pinned: AtomicBool::new(false),
            is_dark: AtomicBool::new(true),
            checking_update: AtomicBool::new(false),
            downloading_update: AtomicBool::new(false),
            persisted: Mutex::new(PersistedState::default()),
            pending_update: Mutex::new(None),
            base_icon: Mutex::new(None),
            base_icon_dims: Mutex::new((0, 0)),
            last_download: Mutex::new(None),
            recent_downloads: Mutex::new(Vec::new()),
            pin_menu: Mutex::new(None),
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
            set_unread_count,
            report_nav_url,
            report_nav_section,
            report_network_state,
            toggle_fullscreen,
            exit_fullscreen_if_active,
            open_last_download_folder,
            request_clear_cache,
            titlebar_ready,
            window_start_drag,
            window_minimize,
            window_toggle_maximize,
            window_hide,
            window_toggle_pin,
            clear_cache_and_reload,
            navigate_content,
            content_go_back,
            content_go_forward,
            content_reload,
            check_for_updates,
            dismiss_update,
            download_and_install_update,
        ])
        .setup(move |app| {
            let handle = app.handle();

            // 恢复持久化状态（缩放比例、已跳过版本、上次检查时间）
            let saved = load_persisted_state(handle);
            let saved_zoom = saved.zoom_pct;
            let last_check_ms = saved.last_update_check_ms;
            if let Ok(mut g) = app.state::<DesktopState>().persisted.lock() {
                *g = saved;
            }

            // 缓存基础图标像素用于动态绘制未读红点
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
            let toggle_shortcut =
                Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyH);
            let _ = app.global_shortcut().register(toggle_shortcut);

            let dark_bg = Color(0x07, 0x07, 0x09, 0xFF);
            let main_win = WindowBuilder::new(app, "main")
                .title("HEIKA 黑卡")
                .inner_size(1280.0, 820.0)
                .min_inner_size(960.0, 640.0)
                .center()
                .resizable(true)
                .decorations(false)
                .shadow(true)
                .visible(!start_minimized)
                .theme(Some(Theme::Dark))
                .background_color(dark_bg)
                .build()?;

            if let Some(icon) = app.default_window_icon() {
                let _ = main_win.set_icon(icon.clone());
            }

            sync_win11_corners(&main_win);
            apply_win11_theme_border(&main_win, true);

            let init_size = main_win.inner_size().unwrap_or(PhysicalSize::new(1280, 820));
            let scale = main_win.scale_factor().unwrap_or(1.0);
            let bar_h = (TITLEBAR_HEIGHT_LOGICAL * scale).round().max(1.0) as u32;
            let content_h = init_size.height.saturating_sub(bar_h).max(1);

            // 子 WebView 1：无边框自绘标题栏（本地可信 UI，与网页零重叠）
            let titlebar_builder =
                WebviewBuilder::new("titlebar", WebviewUrl::App("titlebar.html".into()))
                    .background_color(dark_bg);
            main_win.add_child(
                titlebar_builder,
                PhysicalPosition::new(0, 0),
                PhysicalSize::new(init_size.width.max(1), bar_h),
            )?;

            // 子 WebView 2：远程站点内容区（独立视口从标题栏下方开始）
            let nav_handle = handle.clone();
            let new_win_handle = handle.clone();
            let dl_handle = handle.clone();
            let load_handle = handle.clone();
            let start_url: Url = HOME_URL.parse().expect("valid HOME_URL");
            let content_builder = WebviewBuilder::new("content", WebviewUrl::External(start_url))
                .background_color(dark_bg)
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
                    let is_download = is_likely_download_url(&url);
                    if is_internal_url(&url) && !is_download {
                        if let Some(c) = new_win_handle.get_webview("content") {
                            let _ = c.navigate(url);
                        }
                        show_main_window(&new_win_handle);
                    } else if is_internal_url(&url) && is_download {
                        // 在当前页面内触发下载，避免跳转覆盖用户当前浏览内容
                        if let Some(c) = new_win_handle.get_webview("content") {
                            let cur_host = c
                                .url()
                                .ok()
                                .and_then(|u| u.host_str().map(|h| h.to_ascii_lowercase()));
                            let target_host = url.host_str().map(|h| h.to_ascii_lowercase());
                            let same_host = cur_host.is_some() && cur_host == target_host;
                            let path_lc = url.path().to_ascii_lowercase();
                            if same_host
                                || path_lc.contains("/dl/")
                                || path_lc.contains("/download/")
                            {
                                if let Ok(url_json) = serde_json::to_string(url.as_str()) {
                                    let js = format!(
                                        "(() => {{ const a = document.createElement('a'); a.href = {u}; a.setAttribute('download', ''); a.style.display = 'none'; (document.body || document.documentElement).appendChild(a); a.click(); a.remove(); }})();",
                                        u = url_json
                                    );
                                    let _ = c.eval(&js);
                                }
                            } else {
                                let _ = new_win_handle.opener().open_url(url.as_str(), None::<&str>);
                            }
                        } else {
                            let _ = new_win_handle.opener().open_url(url.as_str(), None::<&str>);
                        }
                    } else {
                        let _ = new_win_handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .on_page_load(move |_webview, payload| {
                    if matches!(payload.event(), PageLoadEvent::Finished) {
                        let u = payload.url().to_string();
                        push_titlebar(
                            &load_handle,
                            serde_json::json!({
                                "activeNav": nav_section_from_url(&u),
                                "network": "online",
                            }),
                        );
                    }
                })
                .on_download(move |_webview, event| {
                    match event {
                        DownloadEvent::Requested { url, destination } => {
                            let name = destination
                                .file_name()
                                .map(|n| n.to_string_lossy().to_string())
                                .filter(|s| !s.is_empty())
                                .unwrap_or_else(|| filename_from_url(&url));
                            push_titlebar(
                                &dl_handle,
                                serde_json::json!({
                                    "download": {
                                        "state": "download_started",
                                        "filename": name,
                                        "text": format!("正在下载：{}…", name),
                                        "canOpen": false,
                                    }
                                }),
                            );
                        }
                        DownloadEvent::Finished { url, path, success } => {
                            let name = path
                                .as_ref()
                                .and_then(|p| p.file_name())
                                .map(|n| n.to_string_lossy().to_string())
                                .filter(|s| !s.is_empty())
                                .unwrap_or_else(|| filename_from_url(&url));
                            record_download(&dl_handle, name.clone(), path.clone(), success);

                            if success {
                                push_titlebar(
                                    &dl_handle,
                                    serde_json::json!({
                                        "download": {
                                            "state": "download_done",
                                            "filename": name,
                                            "text": format!("已下载：{}", name),
                                            "canOpen": true,
                                        }
                                    }),
                                );
                                let notify_handle = dl_handle.clone();
                                let saved_path = path.clone();
                                let notify_name = name;
                                std::thread::spawn(move || {
                                    let short_sha = saved_path
                                        .as_deref()
                                        .and_then(compute_file_sha256)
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
                                            .body(format!("{}\n{}", notify_name, short_sha))
                                            .show();
                                    }
                                });
                            } else {
                                push_titlebar(
                                    &dl_handle,
                                    serde_json::json!({
                                        "download": {
                                            "state": "download_failed",
                                            "filename": name,
                                            "text": format!("下载失败：{}", name),
                                            "canOpen": false,
                                        }
                                    }),
                                );
                                let dnd = dl_handle
                                    .state::<DesktopState>()
                                    .dnd
                                    .load(Ordering::Relaxed);
                                if !dnd {
                                    let _ = dl_handle
                                        .notification()
                                        .builder()
                                        .title("HEIKA 下载失败")
                                        .body(format!("{} 未能完成下载", name))
                                        .show();
                                }
                            }
                        }
                        _ => {}
                    }
                    true
                });

            let content_wv = main_win.add_child(
                content_builder,
                PhysicalPosition::new(0, bar_h as i32),
                PhysicalSize::new(init_size.width.max(1), content_h),
            )?;
            if saved_zoom != 100 {
                let _ = content_wv.set_zoom(saved_zoom as f64 / 100.0);
            }

            layout_children(&main_win);

            // 启动后异步探活：若无法连上站点，切回本地中文离线兜底页
            let probe_handle = handle.clone();
            std::thread::spawn(move || {
                if !probe_site_reachable() {
                    push_titlebar(&probe_handle, serde_json::json!({ "network": "offline" }));
                    if let Some(c) = probe_handle.get_webview("content") {
                        let still_external = c
                            .url()
                            .ok()
                            .map(|u| u.host_str().unwrap_or("").ends_with("heika.cloud"))
                            .unwrap_or(true);
                        if still_external {
                            let _ = c.navigate(
                                "http://tauri.localhost/index.html"
                                    .parse()
                                    .expect("valid fallback url"),
                            );
                        }
                    }
                }
            });

            // 启动 4s 后静默检查更新（距上次检查 >= 12 小时自动提示）
            let update_handle = handle.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(4));
                if now_ms().saturating_sub(last_check_ms) >= AUTO_CHECK_INTERVAL_MS {
                    spawn_update_check(update_handle, false);
                }
            });

            // 二级子菜单托盘结构（Level-1 保持清爽 6 项）
            let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
            let show_item =
                MenuItem::with_id(handle, "show", "显示黑卡 (Ctrl+Shift+H)", true, None::<&str>)?;
            let sep0 = PredefinedMenuItem::separator(handle)?;

            let home_item = MenuItem::with_id(handle, "home", "首页（翻卡）", true, None::<&str>)?;
            let discover_item = MenuItem::with_id(handle, "discover", "发现", true, None::<&str>)?;
            let videos_item = MenuItem::with_id(handle, "videos", "视频流", true, None::<&str>)?;
            let apps_item = MenuItem::with_id(handle, "apps", "应用中心", true, None::<&str>)?;
            let atlas_item = MenuItem::with_id(handle, "atlas", "探索乐园 / 图鉴", true, None::<&str>)?;
            let gacha_item = MenuItem::with_id(handle, "gacha", "每日盲盒扭蛋机", true, None::<&str>)?;
            let messages_item = MenuItem::with_id(handle, "messages", "消息与通知", true, None::<&str>)?;
            let nav_submenu = Submenu::with_items(
                handle,
                "快速前往",
                true,
                &[
                    &home_item,
                    &discover_item,
                    &videos_item,
                    &apps_item,
                    &atlas_item,
                    &gacha_item,
                    &messages_item,
                ],
            )?;

            let back_item = MenuItem::with_id(handle, "back", "返回上一页", true, None::<&str>)?;
            let reload_item = MenuItem::with_id(handle, "reload", "刷新页面", true, None::<&str>)?;
            let clear_cache_item =
                MenuItem::with_id(handle, "clear_cache", "清除网页缓存并刷新", true, None::<&str>)?;
            let page_submenu = Submenu::with_items(
                handle,
                "页面操作",
                true,
                &[&back_item, &reload_item, &clear_cache_item],
            )?;

            let open_dl_item =
                MenuItem::with_id(handle, "open_dl", "打开最近下载位置", true, None::<&str>)?;
            let open_dl_dir_item =
                MenuItem::with_id(handle, "open_dl_dir", "打开下载目录", true, None::<&str>)?;
            let dl_submenu =
                Submenu::with_items(handle, "下载管理", true, &[&open_dl_item, &open_dl_dir_item])?;

            let pin_item = CheckMenuItem::with_id(
                handle,
                "pin",
                "窗口置顶",
                true,
                false,
                None::<&str>,
            )?;
            let autostart_item = CheckMenuItem::with_id(
                handle,
                "autostart",
                "开机自动启动（静默）",
                true,
                autostart_enabled,
                None::<&str>,
            )?;
            let dnd_item =
                CheckMenuItem::with_id(handle, "dnd", "消息免打扰", true, false, None::<&str>)?;
            let pref_sep = PredefinedMenuItem::separator(handle)?;
            let check_update_item = MenuItem::with_id(
                handle,
                "check_update",
                format!("检查更新（v{}）", APP_VERSION),
                true,
                None::<&str>,
            )?;
            let pref_submenu = Submenu::with_items(
                handle,
                "偏好与更新",
                true,
                &[
                    &pin_item,
                    &autostart_item,
                    &dnd_item,
                    &pref_sep,
                    &check_update_item,
                ],
            )?;

            let sep1 = PredefinedMenuItem::separator(handle)?;
            let quit_item = MenuItem::with_id(handle, "quit", "退出黑卡", true, None::<&str>)?;

            if let Ok(mut g) = app.state::<DesktopState>().pin_menu.lock() {
                *g = Some(pin_item.clone());
            }

            let menu = Menu::with_items(
                handle,
                &[
                    &show_item,
                    &sep0,
                    &nav_submenu,
                    &page_submenu,
                    &dl_submenu,
                    &pref_submenu,
                    &sep1,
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
                    "discover" => navigate_main(app, DISCOVER_URL),
                    "videos" => navigate_main(app, VIDEOS_URL),
                    "apps" => navigate_main(app, APPS_URL),
                    "atlas" => navigate_main(app, ATLAS_URL),
                    "gacha" => navigate_main(app, GACHA_URL),
                    "messages" => navigate_main(app, MESSAGES_URL),
                    "back" => {
                        if let Some(c) = app.get_webview("content") {
                            let _ = c.eval("window.history.back()");
                        }
                    }
                    "reload" => {
                        if let Some(c) = app.get_webview("content") {
                            let _ = c.reload();
                        }
                    }
                    "clear_cache" => trigger_clear_cache(app),
                    "pin" => toggle_pin_state(app),
                    "check_update" => spawn_update_check(app.clone(), true),
                    "open_dl" => {
                        open_last_download_location(app);
                    }
                    "open_dl_dir" => {
                        if let Ok(dir) = app.path().download_dir() {
                            let _ = app
                                .opener()
                                .open_path(dir.to_string_lossy().to_string(), None::<&str>);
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
                    "quit" => app.exit(0),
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

            let _ = APP_CODE;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let _ = window.hide();
                }
                WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
                    layout_children(window);
                    sync_window_chrome_state(window.app_handle());
                }
                WindowEvent::Focused(_) => {
                    sync_window_chrome_state(window.app_handle());
                }
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running HEIKA desktop application");
}
