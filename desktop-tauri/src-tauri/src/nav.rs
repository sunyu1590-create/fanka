use url::Url;

pub const HOME_URL: &str = "https://heika.cloud/";
pub const DISCOVER_URL: &str = "https://heika.cloud/?tab=discover";
pub const VIDEOS_URL: &str = "https://heika.cloud/videos";
pub const APPS_URL: &str = "https://heika.cloud/apps";
pub const ATLAS_URL: &str = "https://heika.cloud/atlas";
pub const GACHA_URL: &str = "https://heika.cloud/explore/gacha";
pub const MESSAGES_URL: &str = "https://heika.cloud/?tab=messages";

pub fn is_likely_download_url(url: &Url) -> bool {
    const EXTENSIONS: &[&str] = &[
        ".exe", ".msi", ".apk", ".zip", ".rar", ".7z", ".tar", ".gz", ".dmg", ".deb", ".pdf",
        ".docx", ".xlsx", ".pptx", ".png", ".jpg", ".jpeg", ".webp", ".mp4", ".webm", ".mp3",
        ".json", ".csv",
    ];
    let path = url.path().to_ascii_lowercase();
    if EXTENSIONS.iter().any(|ext| path.ends_with(ext)) {
        return true;
    }
    if path.contains("/dl/") || path.contains("/download/") {
        return true;
    }
    let query = url.query().unwrap_or("").to_ascii_lowercase();
    if query.contains("download=") || query.contains("response-content-disposition=attachment") {
        return true;
    }
    url.query_pairs().any(|(k, v)| {
        let kl = k.to_ascii_lowercase();
        let vl = v.to_ascii_lowercase();
        kl == "download" || (kl == "response-content-disposition" && vl.contains("attachment"))
    })
}

pub fn filename_from_url(url: &Url) -> String {
    url.path_segments()
        .and_then(|mut s| s.next_back())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| "文件".to_string())
}

pub fn is_internal_url(url: &Url) -> bool {
    match url.scheme() {
        "about" | "data" | "blob" | "tauri" => true,
        "http" | "https" => {
            let host = url.host_str().unwrap_or("").to_ascii_lowercase();
            host == "heika.cloud" || host.ends_with(".heika.cloud") || host == "tauri.localhost"
        }
        _ => false,
    }
}

pub fn normalize_nav_section(section: &str) -> Option<&'static str> {
    match section.trim().to_ascii_lowercase().as_str() {
        "home" | "cards" => Some("home"),
        "discover" | "series" | "topics" | "store" => Some("discover"),
        "videos" => Some("videos"),
        "apps" => Some("apps"),
        "atlas" | "explore" | "gacha" => Some("atlas"),
        "messages" => Some("messages"),
        "mine" | "profile" => Some("mine"),
        _ => None,
    }
}

pub fn nav_section_from_url(raw: &str) -> &'static str {
    let Ok(parsed) = Url::parse(raw) else {
        return "home";
    };
    let path = parsed.path().to_ascii_lowercase();
    if path == "/videos" || path.starts_with("/videos/") {
        return "videos";
    }
    if path == "/apps" || path.starts_with("/apps/") {
        return "apps";
    }
    if path == "/atlas"
        || path.starts_with("/atlas/")
        || path == "/explore"
        || path.starts_with("/explore/")
        || path == "/gacha"
        || path.starts_with("/gacha/")
    {
        return "atlas";
    }
    if path == "/messages" || path.starts_with("/messages/") {
        return "messages";
    }
    if let Some((_, val)) = parsed.query_pairs().find(|(k, _)| k.eq_ignore_ascii_case("tab")) {
        let tab = val.to_ascii_lowercase();
        match tab.as_str() {
            "discover" => return "discover",
            "messages" => return "messages",
            "mine" | "profile" => return "mine",
            "home" | "cards" => return "home",
            _ => {}
        }
    }
    if path == "/series"
        || path.starts_with("/series/")
        || path == "/topics"
        || path.starts_with("/topics/")
        || path == "/store"
        || path.starts_with("/store/")
    {
        return "discover";
    }
    "home"
}

pub fn section_to_url(section: &str) -> &'static str {
    match section {
        "discover" => DISCOVER_URL,
        "videos" => VIDEOS_URL,
        "apps" => APPS_URL,
        "atlas" => ATLAS_URL,
        "gacha" => GACHA_URL,
        "messages" => MESSAGES_URL,
        _ => HOME_URL,
    }
}
