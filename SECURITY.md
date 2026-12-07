# BetterBCZ — Security & Privacy Specification (`SECURITY.md`)

## 1. Core Security Principles

1. **Authorized Own-Account Access Only**: BetterBCZ exclusively connects to official Baicizhan servers using the user's own phone/SMS-authenticated session.
2. **Zero Circumvention**: BetterBCZ MUST NEVER bypass VIP/membership restrictions, book ownership checks, server free-quota limits, CAPTCHAs, risk controls, TLS certificate validation, or rate limits.
3. **Zero Telemetry & Zero Third-Party Trackers**: No ads, no analytics SDKs, no remote crash reporters, no third-party backend servers.

---

## 2. Credential & Secret Protection

- **Baicizhan `access_token` & GitHub OAuth `ghu_` / `ghr_` Tokens**:
  - **Windows**: Stored exclusively in Windows Credential Manager (via OS keyring / DPAPI-protected store), never in plaintext JSON settings files.
  - **Android**: Stored exclusively in Android Keystore–backed encrypted storage (`EncryptedSharedPreferences` / Android Keystore AES-256-GCM).
- **No Embedded Secrets**: BetterBCZ contains zero GitHub Client Secrets, zero GitHub App Private Keys, and zero hardcoded user tokens.
  - Private GitHub release access uses GitHub's official **GitHub App OAuth 2.0 Device Flow** (public `client_id` only, repository-scoped `Contents: Read-only`).
- **Logout Hygiene**: Logging out of a Baicizhan account immediately wipes:
  1. Stored `access_token` and session metadata from OS secure storage
  2. WebView cookies & web storage for `.baicizhan.com`, `.baicizhan.org`, `.bczeducation.cn`
  3. Temporary cached `.zpk` / media files
  4. All in-memory session, book, study, and statistics state
  - Preserved across logout: theme settings, shortcut bindings, window geometry, and GitHub Release authorization.

---

## 3. Authenticated WebView & JS Bridge Isolation

- **Trusted Official Domain Whitelist** (matched strictly against parsed URL host, HTTPS required):
  - `baicizhan.com` and `*.baicizhan.com`
  - `baicizhan.org` and `*.baicizhan.org`
  - `bczcdn.com` and `*.bczcdn.com`
  - `bczeducation.cn` and `*.bczeducation.cn`
- **Cookie Isolation**: `access_token` is scoped strictly to `.baicizhan.com`, `.baicizhan.org`, and `.bczeducation.cn`.
- **JS Bridge Gating**: `bcz_system`, `bcz_baseInfo`, `bcz_pageJump`, and `bcz_audioPlayer` check the active page's origin before executing and refuse calls from any untrusted origin.
- **External Links**: Any navigation to a non-whitelisted host is cancelled inside the WebView and opened in the OS default browser with no Baicizhan credentials attached.

---

## 4. Redacted Local Diagnostic Logs

All log entries pass through `src-tauri/src/logging/redact.rs` before writing to the local diagnostic ring buffer or exported file. The redactor strips/masks:
- `access_token=...`, `Bearer ...`, `ghu_...`, `ghr_...`, `gho_...`, `ghp_...`
- `Cookie:` and `Set-Cookie:` header values
- 11-digit Chinese mobile phone numbers (`138****1234`)
- 4–6 digit SMS verification codes and passwords
- Raw binary Thrift request/response payloads containing auth structs

---

## 5. Minimal OS Permissions

- **Windows**: Standard unprivileged user process; no elevation required; closes completely on window close with zero background processes or tray icons.
- **Android**:
  - `INTERNET`, `ACCESS_NETWORK_STATE` (required for online-only operation)
  - `POST_NOTIFICATIONS` (API 33+, requested **only** when user enables daily study reminder)
  - `SCHEDULE_EXACT_ALARM` (requested **only** when user enables daily reminder; automatically degrades to inexact alarm if denied)
  - `RECEIVE_BOOT_COMPLETED` (restores enabled daily reminder after device reboot)
  - Explicitly NOT requested: Camera, Location, Contacts, SMS, broad external storage (`READ_EXTERNAL_STORAGE` / `MANAGE_EXTERNAL_STORAGE`). Downloads use Android MediaStore / Downloads APIs.
