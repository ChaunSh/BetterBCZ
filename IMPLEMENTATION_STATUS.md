# BetterBCZ — Implementation Status (`IMPLEMENTATION_STATUS.md`)

> **Status Legend (Strictly Enforced)**:
> - `Not Started` — No implementation yet.
> - `Investigating` — Reverse engineering or protocol verification in progress.
> - `Implementing` — Active coding in progress.
> - `Implemented` — Code written and unit-tested; **not yet verified against live server / real device**.
> - `Verified` — Verified end-to-end against real Baicizhan official servers and real target devices.
> - `Blocked` — Cannot proceed without missing evidence, permissions, or user approval.

---

## Phase 0 — Reverse Engineering & Architecture Audit

| Item | Status | Notes |
|---|---|---|
| Full audit of `ChaunSh/baicizhan-mobile-original` (7.10.24) + `bcz.apk` (7.10.26) | `Verified` | All 9 feature modules + 14 DEX files audited |
| `FEATURE_INVENTORY.md` | `Implemented` | Complete In Scope / Out of Scope / Needs Investigation matrix |
| `API_CATALOG.md` | `Implemented` | Full Thrift wire protocol + Read/Write RPC separation |
| `REVERSE_ENGINEERING_MAP.md` | `Implemented` | Class/method/protocol to BetterBCZ module mapping |
| `FEASIBILITY_REPORT.md` | `Implemented` | Risk analysis + GitHub App Device Flow verification |
| `ARCHITECTURE.md` & `DECISIONS.md` | `Implemented` | Tauri 2 + Pure Rust Thrift/ZPAK + React M3E architecture |
| GitHub target repository `ChaunSh/BetterBCZ` | `Blocked` | Repo does not exist yet on GitHub; awaiting user confirmation to create as Private |

---

## Phase 1 — Project Foundation

| Item | Status | Notes |
|---|---|---|
| Tauri 2 + React + TypeScript + Vite + Rust workspace | `Not Started` | Starting next |
| Material 3 Expressive Design Tokens + Theme Engine (Light/Dark/System, 6 Windows presets, Android Dynamic Color hook) | `Not Started` | |
| i18n Framework (`zh-CN` complete dictionary, zero hardcoded UI strings) | `Not Started` | |
| Unified Input Mapping Layer (Keyboard / Mouse / Future Gamepad + conflict check) | `Not Started` | |
| Redacted Local Diagnostic Logging & Export | `Not Started` | |
| Custom BetterBCZ Brand Icon (independent vector redesign) | `Not Started` | |
| Windows x64 build verification | `Not Started` | |
| Android ARM64 APK build verification | `Not Started` | |

---

## Phase 2 — Authentication & Official Protocol Layer

| Item | Status | Notes |
|---|---|---|
| Rust `TCompactProtocol` + `TFramedTransport` + Gzip HTTP + Host Fallback | `Not Started` | |
| Rust `ZPAK` v0300 binary unpacker + short-lived cache | `Not Started` | |
| Secure Credential Storage (Windows Credential Manager / Android Keystore) | `Not Started` | |
| Phone + SMS Login (`send_sms_verify_code`, `login_with_phone`) | `Not Started` | |
| Session Auto-Restore & Token Expiry (`check_access_token`, `get_profile`) | `Not Started` | |
| Logout Full Cleanup (Credentials, WebView Cookies/Storage, Memory) | `Not Started` | |
| Live Read-Only API Verification | `Not Started` | Requires user login on test build |

---

## Phase 3 — Core Learning, Wordbooks & Word Details

| Item | Status | Notes |
|---|---|---|
| Home Page (Word Cloud, Progress Card, Today Status, Win Streak, Study Entry) | `Not Started` | |
| Wordbooks (Categories, Browse, Bookshelf, Switch Book, Daily Plan Adjust, Word List Status) | `Not Started` | |
| Vocabulary Learning Session (Classic & Round-Based Sync, All Core Quiz Types, Hints, Combo, Kill) | `Not Started` | |
| Spelling Modes (Full Spell, Card Spell / Fill Blank, Cake Copy / Partial) | `Not Started` | |
| In-Session Word Details (Wiki, Phonetics, Meanings, Examples, Variants, Root/Affix, Exam Freq/Real Exam with strict VIP gating) | `Not Started` | Standalone search/lookup excluded per spec |
| Official Audio Playback Policy (Entry auto-play, Post-answer, US/UK accent, Sentence audio) | `Not Started` | |
| Official Review Scheduling & Daka Check-in | `Not Started` | Write tests require explicit user approval |

---

## Phase 4 — Training & Statistics

| Item | Status | Notes |
|---|---|---|
| Training Hub (`get_train_page_resource`) | `Not Started` | |
| PlusReview Drills (Meaning Choice, Listening, Spelling, Cloze) | `Not Started` | |
| Speed Listening (`PlayNode` sequence, speed, sleep timer) | `Not Started` | |
| Walk Listen (Auto-advance playlist) | `Not Started` | |
| Word Radio (`get_word_radio_topics`, batch playback) | `Not Started` | |
| Self-Test / Fast Test | `Not Started` | |
| Hard Review (`get_hardreview_words` / `get_hardreview_data`) | `Not Started` | |
| AI Quiz (`ai_quiz_start_session` / `submit_answer` / `history` / `accuracy_30d`) | `Not Started` | Voice ASR requires investigation/verification |
| Phrase Match (`MatchReviewActivity`) | `Investigating` | Verifying exact `MatchTestLoader` Thrift endpoint |
| H5 Training Games (4x4, PK, Snatch Word, Word Elimination) | `Not Started` | |
| Statistics (Calendar Daily History, Daka Calendar, Streak, Official Metrics, Memory Curve) | `Not Started` | |

---

## Phase 5 — Together Study (`一起背`)

| Item | Status | Notes |
|---|---|---|
| Trusted-Domain Whitelist & External Browser Handoff | `Not Started` | |
| Windows WebView2 Together Study Window (Cookies + UA + Origin-Gated JS Bridge) | `Not Started` | |
| Android System WebView Plugin (Cookies + UA + Origin-Gated JS Bridge) | `Not Started` | |

---

## Phase 6 — Platform Features & CI/CD

| Item | Status | Notes |
|---|---|---|
| Android Daily Study Reminder (`AlarmManager` exact alarm + fallback + `BOOT_COMPLETED` + auto-cancel) | `Not Started` | |
| Windows Clean Exit (No Tray, No Background Process, No Notifications) | `Not Started` | |
| GitHub Release Module (Public Anonymous + Private GitHub App Device Flow + Manual Refresh + Streaming Download + SHA-256 + Open Installer) | `Not Started` | |
| GitHub Actions CI/CD (Lint/Test + Android ARM64 APK + Windows x64 NSIS EXE) | `Not Started` | |
