use chrono::Utc;
use directories::BaseDirs;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const DEFAULT_RELAY_URL: &str = "https://lab-lemon-pairing.petri.zip";
pub const DEFAULT_PAGE_PORT: u16 = 2938;
pub const CONFIG_VERSION: u8 = 2;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadPairing {
    pub id: String,
    pub companion_id: String,
    pub thread_id: String,
    pub label: String,
    pub token: String,
    pub relay_url: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    pub paired_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_used_at: Option<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub version: u8,
    pub relay_url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub studio_mcp_override: Option<String>,
    #[serde(default)]
    pub autostart_initialized: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub profile_name: Option<String>,
    #[serde(default)]
    pub onboarding_completed: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    #[serde(default)]
    pub threads: Vec<ThreadPairing>,
}

pub const MAX_PROFILE_NAME_LEN: usize = 24;

/// Sanitizes a user's display name for companion labels (length cap + safe characters only).
pub fn sanitize_profile_name(raw: &str) -> Result<String, String> {
    let collapsed = raw
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if collapsed.is_empty() {
        return Err("Enter a short name first.".to_string());
    }
    let char_count = collapsed.chars().count();
    if char_count > MAX_PROFILE_NAME_LEN {
        return Err(format!(
            "Name must be at most {MAX_PROFILE_NAME_LEN} characters."
        ));
    }
    if !collapsed
        .chars()
        .all(|c| c.is_alphabetic() || c.is_ascii_digit() || matches!(c, ' ' | '-' | '_' | '.'))
    {
        return Err("Use only letters, numbers, spaces, hyphens, or dots.".to_string());
    }
    Ok(collapsed)
}

/// Detects a friendly OS name (e.g. "Ubuntu", "Windows", "macOS", or "Linux").
pub fn detect_os_name() -> String {
    #[cfg(target_os = "windows")]
    {
        "Windows".to_string()
    }
    #[cfg(target_os = "macos")]
    {
        "macOS".to_string()
    }
    #[cfg(target_os = "linux")]
    {
        if let Ok(content) = fs::read_to_string("/etc/os-release") {
            for line in content.lines() {
                if let Some(rest) = line.strip_prefix("NAME=") {
                    let clean = rest.trim().trim_matches('"').trim();
                    if !clean.is_empty() && clean.len() <= 24 {
                        // Trim trailing " Linux" for brevity (e.g. "Fedora Linux" -> "Fedora")
                        let short = clean.strip_suffix(" Linux").unwrap_or(clean);
                        return short.to_string();
                    }
                }
            }
        }
        "Linux".to_string()
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        std::env::consts::OS.to_string()
    }
}

pub fn computed_machine_label(profile_name: Option<&str>) -> String {
    let os = detect_os_name();
    match profile_name.map(str::trim).filter(|s| !s.is_empty()) {
        Some(name) => format!("{name} · {os}"),
        None => format!("Roblox Studio ({os})"),
    }
}

impl Default for AppConfig {
    fn default() -> Self {
        let relay_url = std::env::var("LEMON_PAIRING_RELAY_URL")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| DEFAULT_RELAY_URL.to_string());

        Self {
            version: CONFIG_VERSION,
            relay_url,
            studio_mcp_override: None,
            autostart_initialized: false,
            profile_name: None,
            onboarding_completed: false,
            language: None,
            threads: Vec::new(),
        }
    }
}

/// Legacy single-thread v0.1 format written by the Bun companion.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacyV1Config {
    relay_url: String,
    token: String,
    companion_id: String,
    label: String,
    thread_id: String,
}

pub fn config_path() -> PathBuf {
    if let Ok(explicit) = std::env::var("LEMON_PAIRING_CONFIG") {
        let trimmed = explicit.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    if let Some(dirs) = BaseDirs::new() {
        return dirs.config_dir().join("lemon-pairing").join("config.json");
    }
    PathBuf::from("lemon-pairing-config.json")
}

/// Loads v2 config, transparently migrating an existing v1 single-thread pairing
/// so nobody has to re-pair when upgrading from v0.1 to v0.2.
pub fn load_config(path: &Path) -> AppConfig {
    let Ok(raw) = fs::read_to_string(path) else {
        return AppConfig::default();
    };

    if let Ok(v2) = serde_json::from_str::<AppConfig>(&raw) {
        if v2.version == CONFIG_VERSION {
            return v2;
        }
    }

    if let Ok(v1) = serde_json::from_str::<LegacyV1Config>(&raw) {
        if !v1.token.is_empty() && !v1.thread_id.is_empty() {
            let migrated = AppConfig {
                version: CONFIG_VERSION,
                relay_url: v1.relay_url.clone(),
                studio_mcp_override: None,
                autostart_initialized: false,
                profile_name: None,
                onboarding_completed: false,
                language: None,
                threads: vec![ThreadPairing {
                    id: Uuid::new_v4().to_string(),
                    companion_id: v1.companion_id,
                    thread_id: v1.thread_id,
                    label: v1.label,
                    token: v1.token,
                    relay_url: v1.relay_url,
                    enabled: true,
                    paired_at: Utc::now().to_rfc3339(),
                    last_used_at: None,
                }],
            };
            let _ = save_config(path, &migrated);
            return migrated;
        }
    }

    AppConfig::default()
}

/// Atomic write with owner-only `0600` permissions on Unix.
pub fn save_config(path: &Path, config: &AppConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create config dir: {e}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
        }
    }

    let bytes = serde_json::to_vec_pretty(config).map_err(|e| format!("serialize config: {e}"))?;
    let tmp = path.with_extension(format!("json.tmp.{}", Uuid::new_v4()));

    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&tmp)
            .map_err(|e| format!("create temp config: {e}"))?;
        file.write_all(&bytes)
            .map_err(|e| format!("write temp config: {e}"))?;
        file.sync_all()
            .map_err(|e| format!("sync temp config: {e}"))?;
    }

    #[cfg(not(unix))]
    {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|e| format!("create temp config: {e}"))?;
        file.write_all(&bytes)
            .map_err(|e| format!("write temp config: {e}"))?;
        file.sync_all()
            .map_err(|e| format!("sync temp config: {e}"))?;
    }

    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("replace config: {e}")
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_legacy_v1_config_without_losing_pairing() {
        let dir = std::env::temp_dir().join(format!("lp-cfg-test-{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("config.json");
        fs::write(
            &file,
            r#"{
              "relayUrl": "https://lab-lemon-pairing.petri.zip",
              "token": "signed.token",
              "companionId": "comp-1234",
              "label": "Petri Linux",
              "threadId": "1580296435394543819"
            }"#,
        )
        .unwrap();

        let cfg = load_config(&file);
        assert_eq!(cfg.version, CONFIG_VERSION);
        assert_eq!(cfg.threads.len(), 1);
        assert_eq!(cfg.threads[0].thread_id, "1580296435394543819");
        assert_eq!(cfg.threads[0].label, "Petri Linux");
        assert!(cfg.threads[0].enabled);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn saves_and_reloads_multiple_threads_with_0600_perms() {
        let dir = std::env::temp_dir().join(format!("lp-cfg-multi-{}", Uuid::new_v4()));
        let file = dir.join("config.json");
        let cfg = AppConfig {
            version: CONFIG_VERSION,
            relay_url: DEFAULT_RELAY_URL.to_string(),
            studio_mcp_override: None,
            autostart_initialized: false,
            profile_name: Some("Petri".into()),
            onboarding_completed: true,
            language: None,
            threads: vec![
                ThreadPairing {
                    id: "p1".into(),
                    companion_id: "comp-aaaa".into(),
                    thread_id: "thread-1".into(),
                    label: "RPG Studio".into(),
                    token: "tok-1".into(),
                    relay_url: DEFAULT_RELAY_URL.into(),
                    enabled: true,
                    paired_at: "2026-12-10T00:00:00Z".into(),
                    last_used_at: Some("2026-12-10T00:05:00Z".into()),
                },
                ThreadPairing {
                    id: "p2".into(),
                    companion_id: "comp-bbbb".into(),
                    thread_id: "thread-2".into(),
                    label: "Obby Studio".into(),
                    token: "tok-2".into(),
                    relay_url: DEFAULT_RELAY_URL.into(),
                    enabled: false,
                    paired_at: "2026-12-10T00:01:00Z".into(),
                    last_used_at: None,
                },
            ],
        };

        save_config(&file, &cfg).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(&file).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600);
        }

        let reloaded = load_config(&file);
        assert_eq!(reloaded.threads.len(), 2);
        assert_eq!(reloaded.threads[1].enabled, false);
        assert_eq!(
            reloaded.threads[0].last_used_at.as_deref(),
            Some("2026-12-10T00:05:00Z")
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn sanitizes_profile_names_safely() {
        assert_eq!(sanitize_profile_name("  João   Silva ").unwrap(), "João Silva");
        assert_eq!(sanitize_profile_name("Ana-Maria_01").unwrap(), "Ana-Maria_01");
        assert!(sanitize_profile_name("").is_err());
        assert!(sanitize_profile_name("   ").is_err());
        assert!(sanitize_profile_name("<script>alert(1)</script>").is_err());
        assert!(sanitize_profile_name(&"a".repeat(25)).is_err());
    }
}
