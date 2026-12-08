use chrono::Utc;
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

const MAX_LOG_ENTRIES: usize = 1000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub timestamp: String,
    pub level: String,
    pub target: String,
    pub message: String,
}

#[derive(Clone, Default)]
pub struct DiagnosticLogger {
    entries: Arc<Mutex<VecDeque<LogEntry>>>,
}

impl DiagnosticLogger {
    pub fn new() -> Self {
        Self {
            entries: Arc::new(Mutex::new(VecDeque::with_capacity(MAX_LOG_ENTRIES))),
        }
    }

    pub fn log(&self, level: &str, target: &str, message: &str) {
        let redacted = redact_sensitive(message);
        let entry = LogEntry {
            timestamp: Utc::now().to_rfc3339(),
            level: level.to_string(),
            target: target.to_string(),
            message: redacted,
        };
        if let Ok(mut guard) = self.entries.lock() {
            if guard.len() >= MAX_LOG_ENTRIES {
                guard.pop_front();
            }
            guard.push_back(entry);
        }
    }

    pub fn info(&self, target: &str, msg: &str) {
        self.log("INFO", target, msg);
    }

    pub fn warn(&self, target: &str, msg: &str) {
        self.log("WARN", target, msg);
    }

    pub fn error(&self, target: &str, msg: &str) {
        self.log("ERROR", target, msg);
    }

    pub fn snapshot(&self) -> Vec<LogEntry> {
        self.entries
            .lock()
            .map(|g| g.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn export_text(&self) -> String {
        self.snapshot()
            .into_iter()
            .map(|e| format!("{} [{}] [{}] {}", e.timestamp, e.level, e.target, e.message))
            .collect::<Vec<_>>()
            .join("\n")
    }
}

/// Strictly redacts tokens, cookies, GitHub OAuth credentials, SMS codes, and phone numbers.
pub fn redact_sensitive(input: &str) -> String {
    let mut out = input.to_string();

    // Redact key=value secret patterns
    for key in [
        "access_token=",
        "refresh_token=",
        "verify_code=",
        "password=",
        "Cookie:",
        "cookie:",
        "Set-Cookie:",
        "Authorization:",
        "Bearer ",
    ] {
        out = redact_after_marker(&out, key);
    }

    // Redact GitHub token prefixes
    for prefix in ["ghu_", "ghr_", "gho_", "ghp_", "github_pat_"] {
        out = redact_token_prefix(&out, prefix);
    }

    // Redact 11-digit Chinese mobile numbers (1[3-9]xxxxxxxxx -> 138****1234)
    out = redact_cn_phones(&out);
    out
}

fn redact_after_marker(text: &str, marker: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(idx) = rest.find(marker) {
        let end_marker = idx + marker.len();
        result.push_str(&rest[..end_marker]);
        let after = &rest[end_marker..];
        let stop = after
            .find(|c: char| matches!(c, ';' | '&' | '\n' | '\r' | '"' | '\'' | '}' | ','))
            .unwrap_or(after.len());
        result.push_str("[REDACTED]");
        rest = &after[stop..];
    }
    result.push_str(rest);
    result
}

fn redact_token_prefix(text: &str, prefix: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(idx) = rest.find(prefix) {
        result.push_str(&rest[..idx]);
        let after = &rest[idx..];
        let stop = after
            .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
            .unwrap_or(after.len());
        result.push_str("[REDACTED_TOKEN]");
        rest = &after[stop..];
    }
    result.push_str(rest);
    result
}

fn redact_cn_phones(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut result = String::with_capacity(text.len());
    let mut i = 0;
    while i < bytes.len() {
        if i + 11 <= bytes.len()
            && bytes[i] == b'1'
            && (b'3'..=b'9').contains(&bytes[i + 1])
            && bytes[i..i + 11].iter().all(|b| b.is_ascii_digit())
            && (i == 0 || !bytes[i - 1].is_ascii_digit())
            && (i + 11 == bytes.len() || !bytes[i + 11].is_ascii_digit())
        {
            result.push_str(&text[i..i + 3]);
            result.push_str("****");
            result.push_str(&text[i + 7..i + 11]);
            i += 11;
        } else {
            let ch = text[i..].chars().next().unwrap();
            result.push(ch);
            i += ch.len_utf8();
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_tokens_cookies_and_phones() {
        let raw = "POST access_token=secret123; phone=13812345678 Authorization: Bearer ghu_abc123XYZ";
        let clean = redact_sensitive(raw);
        assert!(!clean.contains("secret123"));
        assert!(!clean.contains("13812345678"));
        assert!(clean.contains("138****5678"));
        assert!(!clean.contains("ghu_abc123XYZ"));
        assert!(clean.contains("[REDACTED]"));
    }
}
