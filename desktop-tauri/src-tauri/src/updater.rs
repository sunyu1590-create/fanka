use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{BufReader, Read},
    path::{Path, PathBuf},
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

pub const APP_VERSION: &str = "0.4.0";
pub const APP_CODE: u32 = 400;
pub const MANIFEST_URL: &str = "https://heika.cloud/dl/manifest.json";
pub const DL_BASE_URL: &str = "https://heika.cloud/dl/";
pub const AUTO_CHECK_INTERVAL_MS: u64 = 12 * 60 * 60 * 1000;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedState {
    #[serde(default = "default_zoom")]
    pub zoom_pct: u32,
    #[serde(default)]
    pub last_update_check_ms: u64,
    #[serde(default)]
    pub dismissed_version: String,
    #[serde(default)]
    pub dismissed_code: u32,
}

fn default_zoom() -> u32 {
    100
}

impl Default for PersistedState {
    fn default() -> Self {
        Self {
            zoom_pct: 100,
            last_update_check_ms: 0,
            dismissed_version: String::new(),
            dismissed_code: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowsRelease {
    pub version: String,
    #[serde(default)]
    pub code: u32,
    pub file: String,
    #[serde(default)]
    pub sha256: String,
    #[serde(default)]
    pub size: u64,
    #[serde(default)]
    pub notes: Vec<String>,
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn state_path(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_config_dir().ok()?;
    let _ = fs::create_dir_all(&dir);
    Some(dir.join("state.json"))
}

pub fn load_persisted_state(app: &AppHandle) -> PersistedState {
    let Some(path) = state_path(app) else {
        return PersistedState::default();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return PersistedState::default();
    };
    let mut state: PersistedState = serde_json::from_str(&raw).unwrap_or_default();
    state.zoom_pct = state.zoom_pct.clamp(60, 180);
    state
}

pub fn save_persisted_state(app: &AppHandle, state: &PersistedState) {
    let Some(path) = state_path(app) else {
        return;
    };
    if let Ok(json) = serde_json::to_string_pretty(state) {
        let tmp = path.with_extension("json.tmp");
        if fs::write(&tmp, json).is_ok() {
            let _ = fs::rename(&tmp, &path);
        }
    }
}

pub fn compute_file_sha256(path: &Path) -> Option<String> {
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

fn curl_bin() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        if Path::new(r"C:\Windows\System32\curl.exe").exists() {
            return r"C:\Windows\System32\curl.exe";
        }
    }
    "curl"
}

fn build_curl_cmd() -> Command {
    let mut cmd = Command::new(curl_bin());
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

pub fn probe_site_reachable() -> bool {
    let output = build_curl_cmd()
        .args([
            "--silent",
            "--head",
            "--max-time",
            "6",
            "--connect-timeout",
            "4",
            "https://heika.cloud/",
        ])
        .output();
    match output {
        Ok(o) => o.status.success(),
        Err(_) => true, // 如果 curl 缺失则不误拦正常加载
    }
}

fn is_valid_installer_name(name: &str) -> bool {
    if name.is_empty() || name.len() > 120 || !name.to_ascii_lowercase().ends_with(".exe") {
        return false;
    }
    name.bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'_' || b == b'-')
}

fn parse_semver(ver: &str) -> Vec<u32> {
    ver.trim()
        .trim_start_matches(['v', 'V'])
        .split('.')
        .map(|part| part.trim().parse::<u32>().unwrap_or(0))
        .collect()
}

pub fn is_newer_release(release: &WindowsRelease) -> bool {
    if release.code > 0 && release.code != APP_CODE {
        return release.code > APP_CODE;
    }
    let remote = parse_semver(&release.version);
    let local = parse_semver(APP_VERSION);
    let max_len = remote.len().max(local.len());
    for i in 0..max_len {
        let r = *remote.get(i).unwrap_or(&0);
        let l = *local.get(i).unwrap_or(&0);
        if r != l {
            return r > l;
        }
    }
    false
}

pub fn fetch_remote_release() -> Result<Option<WindowsRelease>, String> {
    let output = build_curl_cmd()
        .args([
            "--silent",
            "--show-error",
            "--fail",
            "--location",
            "--connect-timeout",
            "6",
            "--max-time",
            "12",
            "-H",
            "Accept: application/json",
            "-H",
            "Cache-Control: no-cache",
            MANIFEST_URL,
        ])
        .output()
        .map_err(|e| format!("无法启动更新检查：{}", e))?;

    if !output.status.success() {
        return Err("连接更新服务器失败".to_string());
    }

    let root: serde_json::Value =
        serde_json::from_slice(&output.stdout).map_err(|_| "更新清单格式异常".to_string())?;
    let Some(win) = root.get("windows") else {
        return Ok(None);
    };
    let version = win
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let file = win
        .get("file")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if version.is_empty() || !is_valid_installer_name(&file) {
        return Ok(None);
    }
    let code = win.get("code").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
    let sha256 = win
        .get("sha256")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let size = win.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
    let notes = win
        .get("notes")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.as_str().map(|s| s.trim().to_string()))
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    Ok(Some(WindowsRelease {
        version,
        code,
        file,
        sha256,
        size,
        notes,
    }))
}

pub fn download_and_verify_installer(
    release: &WindowsRelease,
    downloads_dir: &Path,
) -> Result<PathBuf, String> {
    if !is_valid_installer_name(&release.file) {
        return Err("安装包文件名不合法".to_string());
    }
    let _ = fs::create_dir_all(downloads_dir);
    let safe_ver: String = release
        .version
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
        .collect();
    let final_name = if safe_ver.is_empty() {
        release.file.clone()
    } else {
        format!("HEIKA_{}_x64-setup.exe", safe_ver)
    };
    let final_path = downloads_dir.join(final_name);
    let part_path = final_path.with_extension("exe.part");
    let _ = fs::remove_file(&part_path);

    let url = format!("{}{}", DL_BASE_URL, release.file);
    let output = build_curl_cmd()
        .args([
            "--silent",
            "--show-error",
            "--fail",
            "--location",
            "--connect-timeout",
            "10",
            "--max-time",
            "300",
            "-o",
            &part_path.to_string_lossy(),
            &url,
        ])
        .output()
        .map_err(|e| format!("无法启动下载：{}", e))?;

    if !output.status.success() {
        let _ = fs::remove_file(&part_path);
        return Err("下载安装包失败，请稍后重试".to_string());
    }

    let meta = fs::metadata(&part_path).map_err(|_| "下载文件读取失败".to_string())?;
    if meta.len() < 100_000 {
        let _ = fs::remove_file(&part_path);
        return Err("下载文件过小，已中止安装".to_string());
    }

    let actual_sha = compute_file_sha256(&part_path).ok_or_else(|| "无法计算校验码".to_string())?;
    if release.sha256.len() == 64 && actual_sha != release.sha256 {
        let _ = fs::remove_file(&part_path);
        return Err("SHA-256 校验未通过，已删除损坏安装包".to_string());
    }

    if final_path.exists() {
        let _ = fs::remove_file(&final_path);
    }
    fs::rename(&part_path, &final_path).map_err(|e| format!("保存安装包失败：{}", e))?;
    Ok(final_path)
}

pub fn launch_installer(path: &Path) -> Result<(), String> {
    let mut cmd = Command::new(path);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn()
        .map(|_| ())
        .map_err(|e| format!("无法启动安装向导：{}", e))
}
