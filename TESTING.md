# BetterBCZ — Testing & Real-Device Acceptance Guide (`TESTING.md`)

## 1. Testing Principles

1. **Isolated Mocks for Unit Tests Only**: Unit and component tests (`cargo test`, `npm test`) may use deterministic fixtures/mocks strictly inside test modules (`#[cfg(test)]`, `*.test.ts`). Production runtime NEVER returns mock data.
2. **Real Official Server First**: Integration verification runs against real Baicizhan official endpoints.
3. **Write-Test Consent Gate**: Any **development test** that mutates real cloud data (`update_done_data`, `finish_round`, `submit_study_record`, `select_book`, `set_active_plans`, `user_daka_v2`, `cut_word_list`, `reset_done_score_data`) MUST receive explicit user approval before execution. Normal user-initiated study during acceptance testing is expected behavior.

---

## 2. Automated Test Suites

### Rust Core (`cargo test --manifest-path src-tauri/Cargo.toml`)
- `thrift::compact`: varint, zigzag, field delta encoding/decoding, nested structs, lists, maps, `SystemException`/`LogicException`.
- `thrift::transport`: 4-byte big-endian `TFramedTransport` framing & 16MB frame limit guard.
- `thrift::cookies` & `thrift::hosts`: URL-encoded cookie serialization, primary/fallback host routing.
- `zpk`: `ZPAK` v0300 header/entry parsing & zlib decompression.
- `webview::whitelist`: strict official-domain matching (rejects lookalike domains like `baicizhan.com.evil.test`).
- `logging::redact`: ensures tokens, cookies, phone numbers, and SMS codes are redacted.
- `github`: repo URL parser, SHA-256 digest verification, Device Flow state transitions.

### Frontend & Core Business Logic (`npm test`)
- `core/study/sessionMachine`: Preparing -> Quiz -> Wrong Retry -> Wiki -> Settlement transitions, Kill confirmation flow, Advance coordinator gates.
- `core/study/combo`: Tier thresholds (`5 / 10 / 30 / 50 / 100`), cap `999`, wrong-answer reset.
- `core/study/spellEngine`: English normalization, card-spell fill-blank, Cake copy/partial matching.
- `core/audio/studyAudioController`: Entry auto-play once per `presentationSeq`, US/UK accent fallback, post-correct word audio rules.
- `core/wiki/entitlementGuard`: Enforces VIP/purchased-book/free-quota gating without local bypass.
- `input/inputManager`: Semantic action dispatch, modifier combos, conflict detection, persistence, reset defaults.
- `i18n`: Completeness check ensuring no missing translation keys.

---

## 3. Real-Device Acceptance Test Checklist

### 3.1 Authentication
- [ ] Phone number input validation & SMS verification code request (`send_sms_verify_code`)
- [ ] Phone + SMS login (`login_with_phone`) succeeds and loads real profile (`get_profile`)
- [ ] App restart automatically restores session (`check_access_token`) without re-login
- [ ] Expired/revoked token cleanly returns to Login screen
- [ ] Logout clears credentials, WebView cookies, runtime caches, and switches cleanly to another account
- [ ] Android and Windows logged into the same account simultaneously without conflict

### 3.2 Home, Wordbooks & Core Learning
- [ ] Home displays real book progress, today's new/review targets, word cloud, and win streak
- [ ] Wordbooks browse categories, bookshelf, book switching, and daily plan adjustment
- [ ] Learning session runs official quiz types (Picture, Context, Deep, Review Meaning, Spelling), audio auto-play, hints, combo tiers, and word detail (Wiki)
- [ ] Standalone dictionary/search entry is absent
- [ ] VIP Wiki tabs strictly respect account entitlements and server free-quota responses
- [ ] Learning results submit to official server and synchronize accurately across devices
- [ ] Official review schedule matches original client

### 3.3 Training & Statistics
- [ ] Training Hub loads official modules
- [ ] Self-Test, PlusReview drills, Speed Listening, Walk Listen, Word Radio, Hard Review, AI Quiz, and H5 training games operate with real server data
- [ ] Statistics displays official calendar daily history, daka calendar, streak, accuracy/time/progress, and memory curve

### 3.4 Together Study (`一起背`)
- [ ] Loads `https://group.baicizhan.com/study_together` with official login state on Android WebView and Windows WebView2
- [ ] JS Bridge callbacks work on official domain; external links open in system browser without leaking tokens

### 3.5 Platform-Specific
- [ ] **Android Phone & Tablet**: Portrait + Landscape, tablet split-pane layout, Material You dynamic color, daily study reminder (enable/disable, time picker, exact alarm & denied-permission fallback, reboot recovery, auto-cancel after daily goal, tap opens today's study)
- [ ] **Windows 11**: Left sidebar desktop layout, 6 preset accent colors, keyboard navigation + shortcut customization + conflict detection, closing window fully exits with zero background processes/tray/notifications, clean NSIS install & uninstall

### 3.6 GitHub Release Module
- [ ] Empty initial repo URL; validates legal GitHub repo URLs
- [ ] Public repo fetches releases anonymously ONLY on manual refresh
- [ ] Private repo authenticates via GitHub App Device Flow (no PAT, no Client Secret) and fetches releases manually
- [ ] Download progress, retry on failure, saves to system Downloads, verifies SHA-256 when provided, and opens APK installer / EXE setup manually
