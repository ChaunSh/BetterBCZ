# BetterBCZ — Technical Architecture (`ARCHITECTURE.md`)

## 1. Design Goals

1. **Original Business Behavior First**: Faithfully implement Baicizhan 7.10.24/26 protocols, study flows, quiz types, audio rules, and cloud sync models (both Classic `UserStudyApiService` and Round-Based `GameApiService`).
2. **Maximum Cross-Platform Code Reuse**: One Tauri 2 workspace targeting **Android 12+ (ARM64 APK)** and **Windows 11+ (x64 NSIS EXE)**.
3. **Lightweight & Minimal Dependencies**: Pure-Rust `TCompactProtocol` + `TFramedTransport` + `ZPAK` parser, zero analytics/ad/telemetry SDKs, on-demand media loading, no local learning database.
4. **Strict Security & Platform Boundaries**: OS-backed secure credential storage (Android Keystore / Windows Credential Manager), strict domain-whitelisted WebView bridges, no background processes on Windows.

---

## 2. Layered System Architecture

```mermaid
flowchart TB
    subgraph UI["Presentation Layer (React 19 + TypeScript + Vite)"]
        Pages["Pages: Home · Wordbooks · Study · Training · Stats · Together · Settings"]
        M3E["Material 3 Expressive Design Tokens & Responsive Shell"]
        Input["Unified Input Mapping Layer (Keyboard / Mouse / Future Gamepad)"]
        I18n["i18n Layer (zh-CN default, zero hardcoded UI copy)"]
        CoreTS["Core Business Layer (TS): Session State Machine · Audio Policy · Spell Engine · Combo · Entitlement Guard"]
    end

    subgraph Bridge["Tauri 2 IPC Bridge (invoke / events)"]
        Cmds["Typed Rust Commands & Events"]
    end

    subgraph Rust["Rust Core & Protocol Layer (src-tauri/src)"]
        Thrift["Thrift Engine: TCompactProtocol + TFramedTransport + Gzip HTTP + Host Fallback"]
        APIs["Official API Clients: Auth · Study · Game · Resource · Books · Strategy · Stats"]
        ZPK["ZPAK Binary Unpacker (LE Header + FileEntry + Zlib) + Short-lived Runtime Cache"]
        GH["GitHub Release Client (Public REST + GitHub App Device Flow + Streaming Download + SHA-256)"]
        Log["Redacted Local Diagnostic Logger & Exporter"]
    end

    subgraph Platform["Platform Adapter Layer"]
        Win["Windows 11: Credential Manager · WebView2 Together/H5 Window · Downloads · Clean Exit (No Tray/Bg)"]
        And["Android 12+: Android Keystore · Native WebView Plugin · AlarmManager Reminder Plugin · MediaStore Downloads"]
    end

    UI --> Bridge --> Rust --> Platform
    APIs --> Official["Baicizhan Official Servers (*.baicizhan.com / *.bczeducation.cn)"]
    GH --> GitHub["GitHub API (api.github.com / github.com)"]
```

---

## 3. Layer Responsibilities & Language Split

| Layer | Language | Rationale |
|---|---|---|
| **Protocol / Network / Thrift / ZPAK / Crypto / Downloads / GitHub** | **Rust** (`src-tauri/src/`) | Bypasses browser CORS, controls exact `Cookie` and `User-Agent` headers, handles gzipped binary `TCompactProtocol` + `TFramedTransport` frames and `ZPAK` binary unpacking at native speed with minimal RAM, and interfaces directly with OS secure storage. |
| **UI, Material 3 Expressive, Responsive Layout, i18n, Input Mapping** | **TypeScript + React** (`src/`) | Rapid, maintainable responsive UI across Phone, Tablet (split-pane), and Windows Desktop (left navigation rail) with zero code duplication. |
| **Session State Machine, Quiz Engine, Audio Policy, Spell Normalizer** | **TypeScript** (`src/core/`) | Complex interactive state transitions (113 `QuestionType` mappings, card-spell/fill-blank, audio timing gates, combo FX) run synchronously at 60fps in the UI thread with full Vitest unit test coverage, calling Rust commands strictly for network/resource I/O and server sync. |
| **Platform-Specific OS Services** | **Kotlin (Android) + Rust/Win32 (Windows)** | Native Tauri 2 plugins/adapters for Android `AlarmManager` daily reminders, Android Keystore, Android `WebView` + JS Bridge, Windows Credential Manager (`keyring` / DPAPI), and Windows WebView2 child/secondary windows. |

---

## 4. Directory Structure

```text
d:\Develop\BetterBaicizhan\
├── src/                          # React + TypeScript frontend
│   ├── theme/                    # Material 3 Expressive tokens, dynamic color & 6 Windows presets
│   ├── i18n/                     # i18n provider & zh-CN dictionary
│   ├── input/                    # Unified Input Mapping Layer (Keyboard / Mouse / Gamepad interface)
│   ├── core/                     # Pure TS business logic (study machine, audio policy, spell, combo, wiki guard)
│   ├── services/                 # Typed Tauri IPC wrappers
│   ├── stores/                   # Auth, settings, study & book state
│   ├── components/               # M3E primitives, NavigationShell, Quiz, Wiki, WordCloud
│   └── pages/                    # Login, Home, Wordbooks, StudySession, Training, Stats, TogetherStudy, Settings
├── src-tauri/                    # Rust core + Tauri 2 runtime
│   ├── src/
│   │   ├── thrift/               # TCompactProtocol, TFramedTransport, Gzip HTTP, CookieInflator, HostRouter
│   │   ├── api/                  # UnifiedUser, UserStudy, GameApi, Resource, UserBook, Strategy
│   │   ├── zpk/                  # ZPAK v0300 binary parser & short-lived runtime asset server
│   │   ├── storage/              # Secure credential store (Win Credential Mgr / Android Keystore) & settings
│   │   ├── github/               # Public/Private Release API, GitHub App Device Flow, SHA-256 downloader
│   │   ├── webview/              # Trusted-domain official WebView launcher (Together Study / H5 Training)
│   │   ├── reminder/             # Android reminder bridge (no-op / disabled on Windows)
│   │   ├── logging/              # Redacted local diagnostic ring buffer & export
│   │   └── commands.rs           # Tauri IPC command registry
│   ├── capabilities/             # Tauri 2 minimal permission capabilities
│   └── gen/android/              # Tauri 2 Android Gradle project + Kotlin plugins (Reminder, WebView, Keystore)
├── .github/workflows/            # CI/CD: lint/test + Windows NSIS x64 + Android ARM64 APK
└── *.md                          # Engineering & audit documentation
```

---

## 5. Key Cross-Cutting Mechanisms

### 5.1 Online-Only & Short-Lived Cache Policy
- **No local learning database**: All learning records, roadmaps, plans, and statistics are fetched live from Baicizhan servers and held in memory for the active session.
- **Short-lived runtime cache**: Only active-session `.zpk` / media assets are cached temporarily in OS cache dir with an LRU cap (~64 MB) and cleared on logout.
- **Network Failure & Idempotent Submission**: Write RPCs (`update_done_data`, `finish_round`, `submit_study_record`, `user_daka_v2`) never use an offline queue. If a write fails with an ambiguous timeout/network error, the client queries server state (`get_learned_words_list` / `sync_info` / `get_study_record`) before retrying to prevent duplicate or corrupted submissions.

### 5.2 Authenticated WebView Security Model (Together Study & H5 Training)
1. **Strict Origin Whitelist**: Only `https://*.baicizhan.com`, `https://*.baicizhan.org`, `https://*.bczcdn.com`, and `https://*.bczeducation.cn` are trusted.
2. **Scoped Cookies**: `access_token` and device cookies are written exclusively to `.baicizhan.com`, `.baicizhan.org`, and `.bczeducation.cn`.
3. **Origin-Gated JS Bridge**: `window.bcz_system`, `window.bcz_baseInfo`, `window.bcz_pageJump`, and `window.bcz_audioPlayer` verify the current document origin against the whitelist before executing any native call.
4. **External Navigation**: Any navigation outside trusted official domains is cancelled inside the WebView and handed off to the OS default browser with zero Baicizhan cookies/tokens attached.
5. **Logout Cleanup**: Logout purges WebView cookies, WebStorage, and in-memory session state on both Android and Windows.

### 5.3 Unified Input Mapping Layer (Windows Desktop + Future Gamepad)
- All interactive screens consume **semantic actions** (`NEXT`, `PREVIOUS`, `SELECT_1`..`SELECT_4`, `CONFIRM`, `CANCEL`, `REPLAY_AUDIO`, `REPLAY_SENTENCE`, `SHOW_DETAIL`, `KILL_WORD`, `HINT`, `PAUSE`, `EXIT_SESSION`) rather than raw `KeyboardEvent.code`.
- Supports modifier combos (`Ctrl`/`Alt`/`Shift`), real-time conflict detection, deletion, reset-to-defaults, local JSON persistence, a `GamepadBinding` slot schema, and a `FeedbackSink` hook (visual/audio/haptic).

### 5.4 Platform Parity & Differences
- **Windows 11**: Left navigation rail, desktop multi-column views, full keyboard/mouse navigation, WebView2 secondary window for Together Study/H5, clean full exit on window close (no system tray, no background daemon, no Windows notifications/reminders).
- **Android 12+**: Bottom navigation bar on phones, adaptive split-pane layout on tablets/landscape, Android Material You dynamic color (fallback to M3E palette), System WebView for Together Study/H5, on-demand `AlarmManager` daily study reminder with `BOOT_COMPLETED` recovery.
