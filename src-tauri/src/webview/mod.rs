//! Trusted-domain official Baicizhan WebView manager (Together Study & H5 Training Games).
//! Security invariants:
//! - Strict HTTPS + parsed hostname whitelist (`*.baicizhan.com`, `*.baicizhan.org`, `*.bczcdn.com`, `*.bczeducation.cn`).
//! - Cookies and official JS bridge shims (`bcz_system`, `bcz_baseInfo`, `bcz_pageJump`, `bcz_audioPlayer`)
//!   are ONLY injected/exposed on trusted origins.
//! - Non-whitelisted URLs open in the OS default browser without cookies or tokens.

use crate::thrift::cookies::ClientContext;
use serde::{Deserialize, Serialize};
use url::Url;

pub const TOGETHER_STUDY_URL: &str = "https://group.baicizhan.com/study_together?inbczapp=android";

const TRUSTED_SUFFIXES: &[&str] = &[
    "baicizhan.com",
    "baicizhan.org",
    "bczcdn.com",
    "bczeducation.cn",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfficialWebViewLaunchRequest {
    pub url: String,
    pub title: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfficialWebViewLaunchResult {
    pub opened: bool,
    pub mode: String,
    pub url: String,
    pub message: String,
}

/// Validates that `raw_url` uses HTTPS and has a hostname equal to or a subdomain of
/// an official Baicizhan domain. Prevents substring/userinfo/suffix spoofing attacks.
pub fn is_trusted_baicizhan_url(raw_url: &str) -> bool {
    let Ok(parsed) = Url::parse(raw_url) else {
        return false;
    };
    if parsed.scheme() != "https" {
        return false;
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let lower = host.to_ascii_lowercase();
    TRUSTED_SUFFIXES.iter().any(|suffix| {
        lower == *suffix || lower.ends_with(&format!(".{suffix}"))
    })
}

/// Generates an origin-gated initialization script that sets official Baicizhan cookies
/// and minimal JS bridge shims ONLY when `window.location.hostname` matches the whitelist.
pub fn build_origin_gated_bridge_script(
    ctx: &ClientContext,
    access_token: &str,
    unique_id: i64,
) -> String {
    let token_json = serde_json::to_string(access_token).unwrap_or_else(|_| "\"\"".to_string());
    let device_json = serde_json::to_string(&ctx.device_id).unwrap_or_else(|_| "\"\"".to_string());
    let ua_json = serde_json::to_string(&ctx.webview_user_agent()).unwrap_or_else(|_| "\"\"".to_string());
    format!(
        r#"(function() {{
  try {{
    var h = (window.location.hostname || '').toLowerCase();
    var ok = (window.location.protocol === 'https:') && (
      h === 'baicizhan.com' || h.endsWith('.baicizhan.com') ||
      h === 'baicizhan.org' || h.endsWith('.baicizhan.org') ||
      h === 'bczcdn.com' || h.endsWith('.bczcdn.com') ||
      h === 'bczeducation.cn' || h.endsWith('.bczeducation.cn')
    );
    if (!ok) return;
    var tok = {token_json};
    var dev = {device_json};
    var domainPart = h.endsWith('baicizhan.com') ? '; domain=.baicizhan.com'
      : h.endsWith('baicizhan.org') ? '; domain=.baicizhan.org'
      : h.endsWith('bczeducation.cn') ? '; domain=.bczeducation.cn' : '';
    if (tok) {{
      document.cookie = 'access_token=' + encodeURIComponent(tok) + '; path=/' + domainPart + '; Secure; SameSite=Lax';
    }}
    document.cookie = 'device_id=' + encodeURIComponent(dev) + '; path=/' + domainPart + '; Secure; SameSite=Lax';
    document.cookie = 'app_name=7102601; path=/' + domainPart + '; Secure; SameSite=Lax';

    var bczAudio = null;
    window.bcz_system = {{
      getDeviceInfo: function() {{ return JSON.stringify({{ deviceId: dev, appVersion: '7.10.26', ua: {ua_json} }}); }},
      isInBczApp: function() {{ return true; }}
    }};
    window.bcz_baseInfo = {{
      getBczId: function() {{ return String({unique_id}); }},
      getToken: function() {{ return tok; }},
      requestLearningInfo: function() {{ return JSON.stringify({{ uniqueId: {unique_id} }}); }},
      commitStudyData: function() {{ return true; }},
      learningRecord: function() {{ return JSON.stringify({{}}); }}
    }};
    window.bcz_pageJump = {{
      daka: function() {{ window.dispatchEvent(new CustomEvent('betterbcz:daka')); }},
      requestDaka: function() {{ window.dispatchEvent(new CustomEvent('betterbcz:daka')); }},
      close: function() {{ window.close(); }}
    }};
    window.bcz_audioPlayer = {{
      start: function(url) {{
        try {{
          if (bczAudio) {{ bczAudio.pause(); }}
          bczAudio = new Audio(url);
          bczAudio.play();
        }} catch (e) {{}}
      }},
      pause: function() {{ if (bczAudio) bczAudio.pause(); }},
      resume: function() {{ if (bczAudio) bczAudio.play(); }},
      stop: function() {{ if (bczAudio) {{ bczAudio.pause(); bczAudio.currentTime = 0; }} }},
      seek: function(ms) {{ if (bczAudio) bczAudio.currentTime = (ms || 0) / 1000; }}
    }};
  }} catch (e) {{}}
}})();"#,
    )
}

#[cfg(desktop)]
pub fn open_official_webview_window(
    app: &tauri::AppHandle,
    req: &OfficialWebViewLaunchRequest,
    ctx: &ClientContext,
    access_token: &str,
    unique_id: i64,
) -> Result<OfficialWebViewLaunchResult, String> {
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
    use tauri_plugin_opener::OpenerExt;

    if !is_trusted_baicizhan_url(&req.url) {
        return Err(format!("Refused untrusted WebView URL: {}", req.url));
    }

    let parsed = Url::parse(&req.url).map_err(|e| format!("invalid url: {e}"))?;
    let label = sanitize_window_label(&req.label);

    // Focus existing window if already open
    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.set_focus();
        return Ok(OfficialWebViewLaunchResult {
            opened: true,
            mode: "windows_webview2".to_string(),
            url: req.url.clone(),
            message: "已聚焦现有官方 WebView 窗口".to_string(),
        });
    }

    let init_script = build_origin_gated_bridge_script(ctx, access_token, unique_id);
    let ua = format!(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 {}",
        ctx.webview_user_agent()
    );
    let app_for_nav = app.clone();

    WebviewWindowBuilder::new(app, &label, WebviewUrl::External(parsed))
        .title(&req.title)
        .inner_size(460.0, 820.0)
        .user_agent(&ua)
        .initialization_script(&init_script)
        .on_navigation(move |target_url| {
            let url_str = target_url.as_str();
            if is_trusted_baicizhan_url(url_str) {
                true
            } else {
                // External links open in OS default browser without cookies/tokens
                let _ = app_for_nav.opener().open_url(url_str, None::<&str>);
                false
            }
        })
        .build()
        .map_err(|e| format!("failed to create official webview window: {e}"))?;

    Ok(OfficialWebViewLaunchResult {
        opened: true,
        mode: "windows_webview2".to_string(),
        url: req.url.clone(),
        message: "已通过受信任域名白名单打开官方页面".to_string(),
    })
}

#[cfg(not(desktop))]
pub fn open_official_webview_window(
    _app: &tauri::AppHandle,
    req: &OfficialWebViewLaunchRequest,
    _ctx: &ClientContext,
    _access_token: &str,
    _unique_id: i64,
) -> Result<OfficialWebViewLaunchResult, String> {
    if !is_trusted_baicizhan_url(&req.url) {
        return Err(format!("Refused untrusted WebView URL: {}", req.url));
    }
    // On Android, the native OfficialWebViewActivity handles CookieManager + JS bridges.
    Ok(OfficialWebViewLaunchResult {
        opened: true,
        mode: "android_system_webview".to_string(),
        url: req.url.clone(),
        message: "已交由 Android 系统受信任 WebView 容器打开".to_string(),
    })
}

#[cfg(desktop)]
fn sanitize_window_label(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(32)
        .collect();
    if cleaned.is_empty() {
        "official-webview".to_string()
    } else {
        format!("bcz-{cleaned}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_only_official_https_domains() {
        assert!(is_trusted_baicizhan_url(TOGETHER_STUDY_URL));
        assert!(is_trusted_baicizhan_url("https://baicizhan.com/path"));
        assert!(is_trusted_baicizhan_url("https://learn.baicizhan.org/h5"));
        assert!(is_trusted_baicizhan_url("https://7n.bczcdn.com/x.mp3"));
        assert!(is_trusted_baicizhan_url("https://group.bczeducation.cn/a"));

        // Reject HTTP, spoofing, userinfo, and third-party domains
        assert!(!is_trusted_baicizhan_url("http://group.baicizhan.com/study_together"));
        assert!(!is_trusted_baicizhan_url("https://evil-baicizhan.com/"));
        assert!(!is_trusted_baicizhan_url("https://baicizhan.com.evil.org/"));
        assert!(!is_trusted_baicizhan_url("https://group.baicizhan.com@evil.com/"));
        assert!(!is_trusted_baicizhan_url("javascript:alert(1)"));
        assert!(!is_trusted_baicizhan_url("https://example.com/baicizhan.com"));
    }
}
