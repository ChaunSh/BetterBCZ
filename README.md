# BetterBCZ

**BetterBCZ** is a lightweight, cross-platform Baicizhan (百词斩) client built with **Tauri 2**, **Rust**, **React + TypeScript**, and **Material 3 Expressive**, targeting **Android 12+ (ARM64)** and **Windows 11 (x64)**.

> **Compatibility & Attribution Notice**  
> BetterBCZ is an independent, personal third-party client compatible with Baicizhan's official online learning services. It connects directly to official Baicizhan servers using your own Baicizhan account, follows Baicizhan's official learning workflow and cloud data model, and does not include any reverse-engineered code, assets, or unofficial backend servers. BetterBCZ is not affiliated with or endorsed by Baicizhan (成都超有爱科技有限公司).

---

## Core Capabilities

- **Official Account & Cloud Sync**: Phone + SMS login, OS-backed secure credential storage (Android Keystore / Windows Credential Manager), full online sync supporting both Classic and Round-Based official learning protocols.
- **Material 3 Expressive UI**: Responsive layouts tailored for Android phones, Android tablets (split-pane landscape), and Windows 11 desktops (navigation rail), with Light/Dark/System themes, Android dynamic color, and 6 Windows accent presets.
- **Complete Learning & Review**: Home progress & word cloud, Wordbooks & plan management, immersive vocabulary study with official quiz types, audio policies, combo feedback, in-session word details (respecting official VIP/quota boundaries, with standalone search removed), and official review scheduling.
- **Training & Statistics**: Speed Listening, Walk Listen, Word Radio, Self-Test, PlusReview drills, Hard Review, AI Quiz, H5 training games, and official calendar/streak/progress statistics.
- **Together Study (一起背)**: Embedded official `group.baicizhan.com/study_together` via Android System WebView / Windows WebView2 with strict trusted-domain cookie & JS Bridge isolation.
- **Unified Input Mapping (Windows)**: Semantic action layer supporting mouse, customizable keyboard shortcuts with conflict detection, and reserved gamepad bindings.
- **Platform Discipline**: Android-only `AlarmManager` daily study reminder (default off, reboot-resilient, zero foreground service); Windows closes completely with zero tray residency or background processes.
- **Manual GitHub Release Checker**: Supports both public repos (anonymous) and private repos (GitHub App Device Flow — no PAT, no Client Secret), manual refresh, and manual download with SHA-256 verification.

---

## Engineering Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture & module boundaries
- [DECISIONS.md](DECISIONS.md) — Architecture Decision Records (ADRs)
- [FEATURE_INVENTORY.md](FEATURE_INVENTORY.md) — Complete original feature inventory & scope
- [API_CATALOG.md](API_CATALOG.md) — Official Thrift & HTTP API specification
- [REVERSE_ENGINEERING_MAP.md](REVERSE_ENGINEERING_MAP.md) — Evidence-to-implementation map
- [FEASIBILITY_REPORT.md](FEASIBILITY_REPORT.md) — Feasibility, risks & live verification items
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — Live implementation & verification tracker
- [SECURITY.md](SECURITY.md) — Credential storage, WebView isolation, redaction & permissions
- [TESTING.md](TESTING.md) — Automated tests & real-device acceptance checklist

---

## Development & Build

### Prerequisites
- Rust 1.85+ with `x86_64-pc-windows-msvc` and `aarch64-linux-android` targets
- Node.js 20+ & npm
- Android SDK (API 34+) & NDK 27+ & JDK 17 (for Android APK builds)

### Local Commands
```powershell
npm install
npm test
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri dev
npm run tauri build
npm run tauri android build -- --apk --target aarch64
```
