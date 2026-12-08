//! Manual GitHub Release checker & downloader for Settings (PART 12).
//! - Public repo: anonymous GitHub REST API (no auth required).
//! - Private repo: GitHub App OAuth 2.0 Device Flow (public client_id only, ZERO client_secret/private key,
//!   secret-less refresh token rotation, repository-scoped `Contents: Read-only`).
//! - Manual refresh only; manual download to system Downloads; SHA-256 verification when digest provided;
//!   manual installer launch (no silent/auto updates).

use crate::storage::{clear_github_auth, load_github_auth, save_github_auth, StoredGithubAuth};
use chrono::Utc;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::Write;
use std::path::PathBuf;
use url::Url;

const GITHUB_API_ACCEPT: &str = "application/vnd.github+json";
const GITHUB_UA: &str = "BetterBCZ/0.1.0";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedGithubRepo {
    pub owner: String,
    pub repo: String,
    pub canonical_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceFlowStart {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: i64,
    pub interval: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceFlowPollStatus {
    pub status: String, // "authorized" | "authorization_pending" | "slow_down" | "expired_token" | "access_denied" | "error"
    pub message: String,
    pub expires_at_unix: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubReleaseAsset {
    pub id: u64,
    pub name: String,
    pub size: u64,
    pub content_type: String,
    pub browser_download_url: String,
    pub api_url: String,
    pub sha256_digest: Option<String>,
    pub platform_hint: String, // "windows" | "android" | "other"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubReleaseInfo {
    pub tag_name: String,
    pub name: String,
    pub body: String,
    pub html_url: String,
    pub published_at: String,
    pub prerelease: bool,
    pub assets: Vec<GithubReleaseAsset>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseDownloadResult {
    pub saved_path: String,
    pub bytes_written: u64,
    pub computed_sha256: String,
    pub expected_sha256: Option<String>,
    pub sha256_verified: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubAuthSummary {
    pub authenticated: bool,
    pub has_refresh_token: bool,
    pub expires_at_unix: Option<i64>,
}

/// Parses and validates a GitHub repository URL (`https://github.com/owner/repo` or `owner/repo`).
pub fn parse_github_repo_url(input: &str) -> Result<ParsedGithubRepo, String> {
    let trimmed = input.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("请先配置 GitHub 仓库地址".to_string());
    }

    let (owner, repo_raw) = if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
        let parsed = Url::parse(trimmed).map_err(|e| format!("仓库地址格式无效: {e}"))?;
        if parsed.scheme() != "https" {
            return Err("仅支持 HTTPS GitHub 仓库地址".to_string());
        }
        let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
        if host != "github.com" && host != "www.github.com" {
            return Err("仅支持 github.com 仓库地址".to_string());
        }
        let segs: Vec<&str> = parsed
            .path_segments()
            .map(|it| it.filter(|s| !s.is_empty()).collect())
            .unwrap_or_default();
        if segs.len() < 2 {
            return Err("仓库地址需包含 owner/repo".to_string());
        }
        (segs[0].to_string(), segs[1].to_string())
    } else {
        let parts: Vec<&str> = trimmed.split('/').filter(|s| !s.is_empty()).collect();
        if parts.len() != 2 {
            return Err("请输入 https://github.com/owner/repo 或 owner/repo".to_string());
        }
        (parts[0].to_string(), parts[1].to_string())
    };

    let repo = repo_raw.strip_suffix(".git").unwrap_or(&repo_raw).to_string();
    let valid_seg = |s: &str| {
        !s.is_empty()
            && s.len() <= 100
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    };
    if !valid_seg(&owner) || !valid_seg(&repo) {
        return Err("仓库 owner 或 repo 名称包含非法字符".to_string());
    }

    Ok(ParsedGithubRepo {
        canonical_url: format!("https://github.com/{owner}/{repo}"),
        owner,
        repo,
    })
}

pub fn get_auth_summary() -> GithubAuthSummary {
    match load_github_auth() {
        Ok(Some(auth)) => GithubAuthSummary {
            authenticated: !auth.access_token.is_empty(),
            has_refresh_token: auth.refresh_token.as_ref().map(|s| !s.is_empty()).unwrap_or(false),
            expires_at_unix: auth.expires_at_unix,
        },
        _ => GithubAuthSummary {
            authenticated: false,
            has_refresh_token: false,
            expires_at_unix: None,
        },
    }
}

pub fn revoke_local_auth() -> Result<(), String> {
    clear_github_auth().map_err(|e| e.to_string())
}

/// Starts GitHub App OAuth 2.0 Device Flow (public client_id only — zero secret).
pub async fn start_device_flow(client_id: &str) -> Result<DeviceFlowStart, String> {
    let cid = client_id.trim();
    if cid.is_empty() {
        return Err("请先在设置中填写 GitHub App Client ID（无需 Client Secret）".to_string());
    }
    let http = build_http_client()?;
    let resp = http
        .post("https://github.com/login/device/code")
        .header("Accept", "application/json")
        .form(&[("client_id", cid)])
        .send()
        .await
        .map_err(|e| format!("启动 Device Flow 失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("GitHub 返回错误状态 HTTP {}", resp.status()));
    }
    let body: serde_json::Value = resp.json().await.map_err(|e| format!("解析响应失败: {e}"))?;
    if let Some(err) = body.get("error").and_then(|v| v.as_str()) {
        return Err(format!("GitHub 授权错误: {err}"));
    }

    Ok(DeviceFlowStart {
        device_code: body["device_code"].as_str().unwrap_or_default().to_string(),
        user_code: body["user_code"].as_str().unwrap_or_default().to_string(),
        verification_uri: body["verification_uri"]
            .as_str()
            .unwrap_or("https://github.com/login/device")
            .to_string(),
        expires_in: body["expires_in"].as_i64().unwrap_or(900),
        interval: body["interval"].as_i64().unwrap_or(5),
    })
}

/// Polls GitHub once for Device Flow authorization completion and saves tokens in OS secure storage.
pub async fn poll_device_flow(
    client_id: &str,
    device_code: &str,
) -> Result<DeviceFlowPollStatus, String> {
    let http = build_http_client()?;
    let resp = http
        .post("https://github.com/login/oauth/access_token")
        .header("Accept", "application/json")
        .form(&[
            ("client_id", client_id.trim()),
            ("device_code", device_code.trim()),
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
        ])
        .send()
        .await
        .map_err(|e| format!("轮询授权状态失败: {e}"))?;

    let body: serde_json::Value = resp.json().await.map_err(|e| format!("解析令牌响应失败: {e}"))?;
    if let Some(err) = body.get("error").and_then(|v| v.as_str()) {
        let desc = body
            .get("error_description")
            .and_then(|v| v.as_str())
            .unwrap_or(err);
        return Ok(DeviceFlowPollStatus {
            status: err.to_string(),
            message: desc.to_string(),
            expires_at_unix: None,
        });
    }

    let token = body["access_token"].as_str().unwrap_or_default().to_string();
    if token.is_empty() {
        return Ok(DeviceFlowPollStatus {
            status: "error".to_string(),
            message: "未收到有效 access_token".to_string(),
            expires_at_unix: None,
        });
    }

    let refresh_token = body
        .get("refresh_token")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let expires_in = body.get("expires_in").and_then(|v| v.as_i64());
    let expires_at_unix = expires_in.map(|sec| Utc::now().timestamp() + sec);

    let stored = StoredGithubAuth {
        access_token: token,
        refresh_token,
        expires_at_unix,
        token_type: body["token_type"].as_str().unwrap_or("bearer").to_string(),
    };
    save_github_auth(&stored).map_err(|e| format!("保存安全凭据失败: {e}"))?;

    Ok(DeviceFlowPollStatus {
        status: "authorized".to_string(),
        message: "GitHub 私有仓库只读授权成功".to_string(),
        expires_at_unix,
    })
}

/// Secret-less GitHub App refresh token rotation (for public clients).
async fn ensure_valid_token(client_id: &str) -> Option<String> {
    let auth = load_github_auth().ok().flatten()?;
    let now = Utc::now().timestamp();
    let expired = auth
        .expires_at_unix
        .map(|exp| now >= exp - 60)
        .unwrap_or(false);

    if !expired {
        return Some(auth.access_token);
    }

    let refresh_tok = auth.refresh_token?;
    if client_id.trim().is_empty() {
        return Some(auth.access_token);
    }

    let http = build_http_client().ok()?;
    let resp = http
        .post("https://github.com/login/oauth/access_token")
        .header("Accept", "application/json")
        .form(&[
            ("client_id", client_id.trim()),
            ("grant_type", "refresh_token"),
            ("refresh_token", refresh_tok.as_str()),
        ])
        .send()
        .await
        .ok()?;
    let body: serde_json::Value = resp.json().await.ok()?;
    let new_token = body.get("access_token")?.as_str()?.to_string();
    let new_refresh = body
        .get("refresh_token")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or(Some(refresh_tok));
    let new_exp = body
        .get("expires_in")
        .and_then(|v| v.as_i64())
        .map(|sec| Utc::now().timestamp() + sec);

    let updated = StoredGithubAuth {
        access_token: new_token.clone(),
        refresh_token: new_refresh,
        expires_at_unix: new_exp,
        token_type: "bearer".to_string(),
    };
    let _ = save_github_auth(&updated);
    Some(new_token)
}

/// Manually fetches releases from GitHub REST API (anonymous for public repos; Bearer token if authorized).
pub async fn fetch_releases(
    repo_url: &str,
    client_id: &str,
) -> Result<Vec<GithubReleaseInfo>, String> {
    let parsed = parse_github_repo_url(repo_url)?;
    let http = build_http_client()?;
    let api_url = format!(
        "https://api.github.com/repos/{}/{}/releases?per_page=15",
        parsed.owner, parsed.repo
    );

    let mut req = http
        .get(&api_url)
        .header("Accept", GITHUB_API_ACCEPT)
        .header("X-GitHub-Api-Version", "2022-11-28");

    if let Some(tok) = ensure_valid_token(client_id).await {
        req = req.bearer_auth(tok);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("拉取 Release 列表失败: {e}"))?;

    let status = resp.status().as_u16();
    if status == 404 {
        return Err("仓库不存在，或为私有仓库且尚未完成 GitHub 授权（HTTP 404）".to_string());
    }
    if status == 401 || status == 403 {
        return Err(format!("GitHub 访问被拒绝或触发速率限制（HTTP {status}）"));
    }
    if !(200..300).contains(&status) {
        return Err(format!("GitHub API 错误（HTTP {status}）"));
    }

    let raw: Vec<serde_json::Value> = resp
        .json()
        .await
        .map_err(|e| format!("解析 Release JSON 失败: {e}"))?;

    let releases = raw
        .into_iter()
        .map(|r| {
            let assets = r["assets"]
                .as_array()
                .cloned()
                .unwrap_or_default()
                .into_iter()
                .map(|a| {
                    let name = a["name"].as_str().unwrap_or_default().to_string();
                    let lower = name.to_ascii_lowercase();
                    let platform_hint = if lower.ends_with(".exe") || lower.ends_with(".msi") {
                        "windows"
                    } else if lower.ends_with(".apk") {
                        "android"
                    } else {
                        "other"
                    }
                    .to_string();
                    let digest = a
                        .get("digest")
                        .and_then(|v| v.as_str())
                        .and_then(extract_sha256_hex);
                    GithubReleaseAsset {
                        id: a["id"].as_u64().unwrap_or(0),
                        name,
                        size: a["size"].as_u64().unwrap_or(0),
                        content_type: a["content_type"].as_str().unwrap_or_default().to_string(),
                        browser_download_url: a["browser_download_url"]
                            .as_str()
                            .unwrap_or_default()
                            .to_string(),
                        api_url: a["url"].as_str().unwrap_or_default().to_string(),
                        sha256_digest: digest,
                        platform_hint,
                    }
                })
                .collect();

            GithubReleaseInfo {
                tag_name: r["tag_name"].as_str().unwrap_or_default().to_string(),
                name: r["name"].as_str().unwrap_or_default().to_string(),
                body: r["body"].as_str().unwrap_or_default().to_string(),
                html_url: r["html_url"].as_str().unwrap_or_default().to_string(),
                published_at: r["published_at"].as_str().unwrap_or_default().to_string(),
                prerelease: r["prerelease"].as_bool().unwrap_or(false),
                assets,
            }
        })
        .collect();

    Ok(releases)
}

/// Manually downloads a single release asset into the user's system Downloads directory,
/// computing SHA-256 and verifying it when `expected_sha256` is supplied.
pub async fn download_release_asset<F>(
    asset: &GithubReleaseAsset,
    client_id: &str,
    mut on_progress: F,
) -> Result<ReleaseDownloadResult, String>
where
    F: FnMut(u64, u64),
{
    let downloads_dir = dirs::download_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(std::env::temp_dir);
    let safe_name = sanitize_filename(&asset.name);
    let dest_path: PathBuf = downloads_dir.join(&safe_name);

    let http = build_http_client()?;
    let token = ensure_valid_token(client_id).await;

    // Private repo assets MUST be downloaded via the API asset URL with `Accept: application/octet-stream`
    let (target_url, accept_header) = if token.is_some() && !asset.api_url.is_empty() {
        (asset.api_url.as_str(), "application/octet-stream")
    } else {
        (asset.browser_download_url.as_str(), "*/*")
    };

    let mut req = http.get(target_url).header("Accept", accept_header);
    if let Some(tok) = token {
        req = req.bearer_auth(tok);
    }

    let resp = req.send().await.map_err(|e| format!("下载请求失败: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("下载失败（HTTP {}）", resp.status()));
    }

    let total = resp.content_length().unwrap_or(asset.size);
    let mut file = File::create(&dest_path).map_err(|e| format!("创建文件失败: {e}"))?;
    let mut hasher = Sha256::new();
    let mut written: u64 = 0;

    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("读取下载流失败: {e}"))?;
        file.write_all(&bytes).map_err(|e| format!("写入文件失败: {e}"))?;
        hasher.update(&bytes);
        written += bytes.len() as u64;
        on_progress(written, total);
    }
    file.flush().map_err(|e| format!("刷新文件失败: {e}"))?;

    let computed = hex::encode(hasher.finalize());
    let verified = asset
        .sha256_digest
        .as_ref()
        .map(|exp| verify_sha256(&computed, exp));

    Ok(ReleaseDownloadResult {
        saved_path: dest_path.to_string_lossy().to_string(),
        bytes_written: written,
        computed_sha256: computed,
        expected_sha256: asset.sha256_digest.clone(),
        sha256_verified: verified,
    })
}

pub fn extract_sha256_hex(raw: &str) -> Option<String> {
    let cleaned = raw
        .trim()
        .strip_prefix("sha256:")
        .unwrap_or(raw.trim())
        .to_ascii_lowercase();
    if cleaned.len() == 64 && cleaned.chars().all(|c| c.is_ascii_hexdigit()) {
        Some(cleaned)
    } else {
        None
    }
}

pub fn verify_sha256(computed_hex: &str, expected_hex: &str) -> bool {
    computed_hex.eq_ignore_ascii_case(expected_hex.trim())
}

fn sanitize_filename(name: &str) -> String {
    let base = name
        .rsplit(|c| c == '/' || c == '\\')
        .next()
        .unwrap_or("betterbcz-release.bin");
    let clean: String = base
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .collect();
    if clean.is_empty() {
        "betterbcz-release.bin".to_string()
    } else {
        clean
    }
}

fn build_http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(GITHUB_UA)
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| format!("http client init error: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_github_repo_urls_strictly() {
        let p = parse_github_repo_url("https://github.com/ChaunSh/BetterBCZ").unwrap();
        assert_eq!(p.owner, "ChaunSh");
        assert_eq!(p.repo, "BetterBCZ");

        let p2 = parse_github_repo_url("ChaunSh/BetterBCZ.git").unwrap();
        assert_eq!(p2.repo, "BetterBCZ");

        assert!(parse_github_repo_url("").is_err());
        assert!(parse_github_repo_url("http://github.com/ChaunSh/BetterBCZ").is_err());
        assert!(parse_github_repo_url("https://gitlab.com/a/b").is_err());
        assert!(parse_github_repo_url("https://github.com/onlyowner").is_err());
    }

    #[test]
    fn extracts_and_verifies_sha256_digest() {
        let hex64 = "a".repeat(64);
        let prefixed = format!("sha256:{hex64}");
        assert_eq!(extract_sha256_hex(&prefixed), Some(hex64.clone()));
        assert!(verify_sha256(&hex64.to_uppercase(), &hex64));
        assert!(!verify_sha256(&"b".repeat(64), &hex64));
        assert_eq!(extract_sha256_hex("md5:1234"), None);
    }
}
