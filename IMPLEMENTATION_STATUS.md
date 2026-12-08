# BetterBCZ — Implementation Status (`IMPLEMENTATION_STATUS.md`)

> **Status Legend (Strictly Enforced)**:
> - `Not Started` — No implementation yet.
> - `Investigating` — Reverse engineering or protocol verification in progress.
> - `Implementing` — Active coding in progress.
> - `Implemented` — Code written, unit-tested, and compiled into target artifacts; **not yet verified against live server / real device**.
> - `Verified` — Verified end-to-end against real Baicizhan official servers and real target devices.
> - `Blocked` — Cannot proceed without missing evidence, permissions, or user approval.

---

## Phase 0 — Reverse Engineering & Architecture Audit

| Item | Status | Notes |
|---|---|---|
| Full audit of `ChaunSh/baicizhan-mobile-original` (7.10.24) + `bcz.apk` (7.10.26) | `Verified` | All 9 feature modules + 14 DEX files audited |
| `FEATURE_INVENTORY.md` | `Implemented` | Complete In Scope / Out of Scope / Needs Investigation matrix |
| `API_CATALOG.md` | `Implemented` | Full Thrift wire protocol + Read/Write RPC separation (including `/rpc/users` `BSUsers` phrase match discovery) |
| `REVERSE_ENGINEERING_MAP.md` | `Implemented` | Class/method/protocol to BetterBCZ module mapping |
| `FEASIBILITY_REPORT.md` | `Implemented` | Risk analysis + GitHub App Device Flow verification |
| `ARCHITECTURE.md` & `DECISIONS.md` | `Implemented` | Tauri 2 + Pure Rust Thrift/ZPAK + React M3E architecture |
| GitHub target repository `ChaunSh/BetterBCZ` | `Blocked` | Repo does not exist yet on GitHub; awaiting user confirmation to create as Private and push |

---

## Phase 1 — Project Foundation

| Item | Status | Notes |
|---|---|---|
| Tauri 2 + React + TypeScript + Vite + Rust workspace | `Implemented` | `tsc --noEmit` + `vite build` (`105.5 kB` gzip JS) + `cargo test` green |
| Material 3 Expressive Design Tokens + Theme Engine (Light/Dark/System, 6 Windows presets, Android Dynamic Color hook) | `Implemented` | `src/theme/tokens.ts`, `src/theme/m3e.css` |
| i18n Framework (`zh-CN` complete dictionary, zero hardcoded UI strings) | `Implemented` | `src/i18n/zh-CN.ts`, `src/i18n/index.ts` |
| Unified Input Mapping Layer (Keyboard / Mouse / Future Gamepad + conflict check) | `Implemented` | `src/input/inputMap.ts` + Vitest unit tests passing |
| Redacted Local Diagnostic Logging & Export | `Implemented` | `src-tauri/src/logging/mod.rs` + unit tests verifying token/cookie/phone redaction |
| Custom BetterBCZ Brand Icon (independent vector redesign) | `Implemented` | `assets/betterbcz-icon.svg` + generated PNG/ICO app icons |
| Windows x64 NSIS EXE build | `Implemented` | Built `BetterBCZ_0.1.0_x64-setup.exe` (`2.10 MiB`); pending live Windows 11 acceptance run |
| Android 12+ ARM64 APK build | `Implemented` | Built `app-universal-debug.apk` (`minSdk=31`, `arm64-v8a`); pending real Android 12+ device test |

---

## Phase 2 — Authentication & Official Protocol Layer

| Item | Status | Notes |
|---|---|---|
| Rust `TCompactProtocol` + `TFramedTransport` + Gzip HTTP + Host Fallback | `Implemented` | `src-tauri/src/thrift/*` + 5 unit tests passing |
| Rust `ZPAK` v0300 binary unpacker + bounded LRU cache | `Implemented` | `src-tauri/src/zpk/mod.rs`, `src-tauri/src/api/resource.rs` + unit test passing |
| Secure Credential Storage (Windows Credential Manager / Android Keystore) | `Implemented` | `src-tauri/src/storage/mod.rs`, `BetterBczKeystore.kt` |
| Phone + SMS Login (`send_sms_verify_code`, `login_with_phone`) | `Implemented` | `src-tauri/src/api/auth.rs`, `src/pages/LoginPage.tsx` |
| Session Auto-Restore & Token Expiry (`check_access_token`, `get_profile`) | `Implemented` | `src-tauri/src/commands.rs`, `src/stores/appStore.tsx` |
| Logout Full Cleanup (Credentials, Cache, Memory) | `Implemented` | `auth_logout` + `OfficialWebViewActivity.clearOfficialCookies()` |
| Live Read-Only API Verification | `Not Started` | Requires user login on local Windows/Android build |

---

## Phase 3 — Core Learning, Wordbooks & Word Details

| Item | Status | Notes |
|---|---|---|
| Home Page (Word Cloud, Progress Card, Today Status, Win Streak, Study Entry, Together Study) | `Implemented` | `src/pages/HomePage.tsx`, `src/components/WordCloudCanvas.tsx` |
| Wordbooks (Categories, Browse, Bookshelf, Switch Book, Daily Plan Adjust, Word List Status) | `Implemented` | `src/pages/WordbooksPage.tsx`, `src-tauri/src/api/books.rs` |
| Vocabulary Learning Session (Classic & Round-Based Sync, Choice/Picture/Spell, Hints, Combo, Kill) | `Implemented` | `src/core/study/*`, `src/pages/StudySessionPage.tsx` + 5 Vitest unit tests |
| Spelling Modes (Full Spell, Fill Blank, Copy) | `Implemented` | `src/core/study/spellEngine.ts` + unit tests |
| In-Session Word Details (Wiki, Phonetics, Meanings, Examples, Root/Affix, Exam Freq with strict VIP/quota gating) | `Implemented` | `src/components/WordDetailPanel.tsx`, `src/core/wiki/entitlementGuard.ts` (standalone search excluded per spec) |
| Official Audio Playback Policy (Entry auto-play, Post-answer 1000ms cap, US/UK accent fallback, Sentence audio) | `Implemented` | `src/core/audio/studyAudioController.ts` |
| Official Review Scheduling & Daka Check-in | `Implemented` | Wired to `update_done_data`, `finish_round`, `user_daka_v2`; live write testing requires explicit user approval |

---

## Phase 4 — Training & Statistics

| Item | Status | Notes |
|---|---|---|
| Training Hub & Sub-modules | `Implemented` | `src/pages/TrainingPage.tsx` |
| PlusReview Drills (Meaning Choice, Listening, Spelling) | `Implemented` | Launches `StudySessionPage` with real book queue |
| Speed Listening (`PlayNode` queue, 0.75x–1.5x speed, sleep timer) | `Implemented` | `src/pages/TrainingPage.tsx` |
| Walk Listen (Auto-advance playlist) | `Implemented` | `src/pages/TrainingPage.tsx` |
| Word Radio (`get_word_radio_topics`, multi-track playback) | `Implemented` | `src-tauri/src/api/resource.rs`, `src/pages/TrainingPage.tsx` |
| Self-Test / Fast Test | `Implemented` | `src/pages/TrainingPage.tsx` |
| Hard Review (`get_hardreview_words`) | `Implemented` | `src-tauri/src/api/resource.rs`, `src/pages/TrainingPage.tsx` |
| AI Quiz (`ai_quiz_get_accuracy_30d`, `start_session`, `submit_answer`) | `Implemented` | `src-tauri/src/api/game.rs`, `src/pages/TrainingPage.tsx` (voice ASR deferred pending live capture) |
| Phrase Match (`MatchReviewActivity`) | `Investigating` | Endpoint confirmed in DEX (`BSUsers` `/rpc/users`: `get_word_friends_info`, `redo_word_friend`, `save_word_friend_done_record`); live JSON schema & write payload require live verification before enabling write sync |
| H5 Training Games (4x4, PK, Snatch Word, Word Elimination) | `Implemented` | Exact official URLs via trusted-domain WebView launcher |
| Statistics (Calendar Daily History, Daka Calendar, Win Streak, Official Metrics, Memory Curve) | `Implemented` | `src/pages/StatsPage.tsx` |

---

## Phase 5 — Together Study (`一起背`)

| Item | Status | Notes |
|---|---|---|
| Trusted-Domain Whitelist & External Browser Handoff | `Implemented` | `src-tauri/src/webview/mod.rs` + unit tests rejecting HTTP/spoofed hosts |
| Windows WebView2 Together Study Window (Cookies + UA + Origin-Gated JS Bridge) | `Implemented` | `open_official_webview_window` |
| Android System WebView Activity (Cookies + UA + Origin-Gated JS Bridge) | `Implemented` | `OfficialWebViewActivity.kt` |

---

## Phase 6 — Platform Features & CI/CD

| Item | Status | Notes |
|---|---|---|
| Android Daily Study Reminder (`AlarmManager` exact alarm + fallback + `BOOT_COMPLETED` + auto-cancel) | `Implemented` | `DailyReminderScheduler.kt`, `src-tauri/src/reminder/mod.rs`, `SettingsPage.tsx` |
| Windows Clean Exit (No Tray, No Background Process, No Notifications) | `Implemented` | `src-tauri/src/lib.rs` (`CloseRequested -> exit(0)`), `reminder/mod.rs` explicitly disabled on Windows |
| GitHub Release Module (Public Anonymous + Private GitHub App Device Flow + Manual Refresh + Streaming Download + SHA-256 + Manual Open) | `Implemented` | `src-tauri/src/github/mod.rs` + unit tests, `src/pages/SettingsPage.tsx` |
| GitHub Actions CI/CD (Vitest + Cargo Test + Windows x64 NSIS EXE + Android ARM64 APK) | `Implemented` | `.github/workflows/ci.yml` (artifact upload only; manual Release approval enforced) |
