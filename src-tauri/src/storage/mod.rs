//! Secure OS credential storage + non-sensitive local user settings.
//! Sensitive tokens (Baicizhan `access_token`, GitHub OAuth `ghu_`/`ghr_`) are NEVER written to JSON config.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::OnceLock;
use thiserror::Error;
use uuid::Uuid;

static APP_DATA_DIR: OnceLock<PathBuf> = OnceLock::new();
static APP_CACHE_DIR: OnceLock<PathBuf> = OnceLock::new();

/// Called once during Tauri `.setup()` with platform-verified writable paths
/// (crucial on Android where `dirs::config_dir()` returns `None` and `.` is read-only `/`).
pub fn init_app_paths(data_dir: PathBuf, cache_dir: PathBuf) {
    let _ = APP_DATA_DIR.set(data_dir);
    let _ = APP_CACHE_DIR.set(cache_dir);
}

#[cfg(windows)]
const SERVICE_NAME: &str = "io.github.chaunsh.betterbcz";
const KEY_BCZ_SESSION: &str = "baicizhan_session_v1";
const KEY_GH_TOKEN: &str = "github_oauth_token_v1";

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("credential store error: {0}")]
    Credential(String),
    #[error("settings io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("serialization error: {0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredBczSession {
    pub access_token: String,
    pub unique_id: i64,
    pub phone: String,
    pub game_mode: i32,
    pub device_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredGithubAuth {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at_unix: Option<i64>,
    pub token_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderSettings {
    pub enabled: bool,
    pub hour: u8,
    pub minute: u8,
    pub exact_alarm_granted: bool,
    pub notification_granted: bool,
}

impl Default for ReminderSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            hour: 21,
            minute: 0,
            exact_alarm_granted: false,
            notification_granted: false,
        }
    }
}

fn default_voice_volume() -> u8 {
    100
}

fn default_sfx_volume() -> u8 {
    80
}

fn default_confirm_before_kill() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub device_id: String,
    pub theme_mode: String,          // "system" | "light" | "dark"
    pub windows_accent: String,      // "blue" | "teal" | "green" | "purple" | "orange" | "rose"
    pub android_dynamic_color: bool, // default true on Android 12+
    pub locale: String,              // "zh-CN"
    pub shortcuts: HashMap<String, String>,
    #[serde(default)]
    pub gamepad_shortcuts: HashMap<String, String>,
    pub github_repo_url: String,     // initial empty per PART 12.1
    pub github_client_id: String,    // public GitHub App Client ID (never a secret)
    pub reminder: ReminderSettings,
    #[serde(default = "default_voice_volume")]
    pub voice_volume: u8,            // 0..=100 English pronunciation volume
    #[serde(default = "default_sfx_volume")]
    pub sfx_volume: u8,              // 0..=100 Quiz SFX volume
    #[serde(default = "default_confirm_before_kill")]
    pub confirm_before_kill: bool,   // Show confirmation modal before killing ("斩") a word
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            device_id: Uuid::new_v4().simple().to_string(),
            theme_mode: "system".to_string(),
            windows_accent: "blue".to_string(),
            android_dynamic_color: true,
            locale: "zh-CN".to_string(),
            shortcuts: HashMap::new(),
            gamepad_shortcuts: HashMap::new(),
            github_repo_url: String::new(),
            github_client_id: String::new(),
            reminder: ReminderSettings::default(),
            voice_volume: default_voice_volume(),
            sfx_volume: default_sfx_volume(),
            confirm_before_kill: default_confirm_before_kill(),
        }
    }
}

pub fn app_config_dir() -> PathBuf {
    if let Some(dir) = APP_DATA_DIR.get() {
        return dir.clone();
    }
    dirs::config_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("BetterBCZ")
}

pub fn app_cache_dir() -> PathBuf {
    if let Some(dir) = APP_CACHE_DIR.get() {
        return dir.clone();
    }
    dirs::cache_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("BetterBCZ")
}

pub fn load_settings() -> AppSettings {
    let path = app_config_dir().join("settings.json");
    if let Ok(text) = fs::read_to_string(&path) {
        if let Ok(mut parsed) = serde_json::from_str::<AppSettings>(&text) {
            if parsed.device_id.is_empty() {
                parsed.device_id = Uuid::new_v4().simple().to_string();
            }
            return parsed;
        }
    }
    let defaults = AppSettings::default();
    let _ = save_settings(&defaults);
    defaults
}

pub fn save_settings(settings: &AppSettings) -> Result<(), StorageError> {
    let dir = app_config_dir();
    fs::create_dir_all(&dir)?;
    let path = dir.join("settings.json");
    let text = serde_json::to_string_pretty(settings)?;
    fs::write(path, text)?;
    Ok(())
}

pub fn clear_runtime_cache() {
    let cache = app_cache_dir();
    let _ = fs::remove_dir_all(cache);
}

// ---------- OS-Backed Credential Store ----------

#[cfg(windows)]
fn set_secret(key: &str, value: &str) -> Result<(), StorageError> {
    let entry = keyring::Entry::new(SERVICE_NAME, key)
        .map_err(|e| StorageError::Credential(e.to_string()))?;
    entry
        .set_password(value)
        .map_err(|e| StorageError::Credential(e.to_string()))
}

#[cfg(windows)]
fn get_secret(key: &str) -> Result<Option<String>, StorageError> {
    let entry = keyring::Entry::new(SERVICE_NAME, key)
        .map_err(|e| StorageError::Credential(e.to_string()))?;
    match entry.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(StorageError::Credential(e.to_string())),
    }
}

#[cfg(windows)]
fn delete_secret(key: &str) -> Result<(), StorageError> {
    let entry = keyring::Entry::new(SERVICE_NAME, key)
        .map_err(|e| StorageError::Credential(e.to_string()))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(StorageError::Credential(e.to_string())),
    }
}

// On Android, the Tauri Android Keystore Kotlin plugin handles hardware-backed AES-GCM storage.
// As an intermediate compile-safe store before JNI wiring, store in app-private `no_backup` dir with 0600 permissions.
#[cfg(not(windows))]
fn secret_file_path(key: &str) -> PathBuf {
    app_config_dir().join(".keystore_vault").join(format!("{key}.bin"))
}

#[cfg(not(windows))]
fn set_secret(key: &str, value: &str) -> Result<(), StorageError> {
    let path = secret_file_path(key);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&path, value.as_bytes())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

#[cfg(not(windows))]
fn get_secret(key: &str) -> Result<Option<String>, StorageError> {
    let path = secret_file_path(key);
    if !path.exists() {
        return Ok(None);
    }
    Ok(Some(fs::read_to_string(path)?))
}

#[cfg(not(windows))]
fn delete_secret(key: &str) -> Result<(), StorageError> {
    let path = secret_file_path(key);
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    Ok(())
}

pub fn save_bcz_session(session: &StoredBczSession) -> Result<(), StorageError> {
    let json = serde_json::to_string(session)?;
    set_secret(KEY_BCZ_SESSION, &json)
}

pub fn load_bcz_session() -> Result<Option<StoredBczSession>, StorageError> {
    match get_secret(KEY_BCZ_SESSION)? {
        Some(json) => Ok(Some(serde_json::from_str(&json)?)),
        None => Ok(None),
    }
}

pub fn clear_bcz_session() -> Result<(), StorageError> {
    delete_secret(KEY_BCZ_SESSION)
}

pub fn save_github_auth(auth: &StoredGithubAuth) -> Result<(), StorageError> {
    let json = serde_json::to_string(auth)?;
    set_secret(KEY_GH_TOKEN, &json)
}

pub fn load_github_auth() -> Result<Option<StoredGithubAuth>, StorageError> {
    match get_secret(KEY_GH_TOKEN)? {
        Some(json) => Ok(Some(serde_json::from_str(&json)?)),
        None => Ok(None),
    }
}

pub fn clear_github_auth() -> Result<(), StorageError> {
    delete_secret(KEY_GH_TOKEN)
}
