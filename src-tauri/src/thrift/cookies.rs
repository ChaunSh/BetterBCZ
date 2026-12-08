//! Cookie and User-Agent builder matching `com.baicizhan.client.business.thrift.b` (`BaicizhanCookieInflator`).

use chrono::Local;

pub const APP_VERSION_NAME: &str = "7.10.26";
pub const APP_VERSION_CODE: &str = "7102601";
pub const OS_VERSION_COMPAT: &str = "14";

#[derive(Debug, Clone)]
pub struct ClientContext {
    pub device_id: String,
    pub device_name: String,
    pub device_brand: String,
    pub channel: String,
    pub time_zone: String,
}

impl ClientContext {
    pub fn new(device_id: String) -> Self {
        Self {
            device_id,
            device_name: "android/BetterBCZ".to_string(),
            device_brand: "BetterBCZ".to_string(),
            channel: "official".to_string(),
            time_zone: "Asia/Shanghai".to_string(),
        }
    }

    pub fn user_agent(&self) -> String {
        format!("bcz_app/android/{APP_VERSION_NAME} os_version/{OS_VERSION_COMPAT}")
    }

    pub fn webview_user_agent(&self) -> String {
        format!(
            "bcz_app_android/{APP_VERSION_CODE} android_version/{OS_VERSION_COMPAT} device_name/{} os_version/{OS_VERSION_COMPAT}",
            self.device_name.replace(' ', "")
        )
    }

    pub fn build_cookie_header(&self, access_token: Option<&str>) -> String {
        let now = Local::now();
        let client_time = now.timestamp_millis().to_string();
        let serial_suffix = now.format("%d%H%M%S").to_string();
        let dev_prefix = if self.device_id.len() >= 10 {
            format!(
                "{}{}",
                &self.device_id[..5],
                &self.device_id[self.device_id.len() - 5..]
            )
        } else {
            self.device_id.clone()
        };
        let serial = format!("{dev_prefix}{serial_suffix}");

        let mut pairs: Vec<(&str, String)> = vec![
            ("device_name", self.device_name.clone()),
            ("device_brand", self.device_brand.clone()),
            ("device_id", self.device_id.clone()),
            ("app_name", APP_VERSION_CODE.to_string()),
            ("channel", self.channel.clone()),
            ("version", OS_VERSION_COMPAT.to_string()),
            ("device_version", OS_VERSION_COMPAT.to_string()),
            ("os_version", OS_VERSION_COMPAT.to_string()),
            ("client_time", client_time),
            ("serial", serial),
            ("time_zone", self.time_zone.clone()),
        ];

        if let Some(tok) = access_token {
            if !tok.is_empty() {
                pairs.push(("access_token", tok.to_string()));
            }
        }

        pairs
            .into_iter()
            .map(|(k, v)| format!("{k}={}", urlencoding::encode(&v)))
            .collect::<Vec<_>>()
            .join("; ")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_cookie_pairs_with_optional_token() {
        let ctx = ClientContext::new("abcdef1234567890".to_string());
        let no_tok = ctx.build_cookie_header(None);
        assert!(!no_tok.contains("access_token="));
        assert!(no_tok.contains("device_id=abcdef1234567890"));
        assert!(no_tok.contains("time_zone=Asia%2FShanghai"));

        let with_tok = ctx.build_cookie_header(Some("tok+1/2"));
        assert!(with_tok.contains("access_token=tok%2B1%2F2"));
    }
}
