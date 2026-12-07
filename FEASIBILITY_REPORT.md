# BetterBCZ — Feasibility & Risk Report (`FEASIBILITY_REPORT.md`)

> **Date**: 2026-12-08  
> **Audit Scope**: Full Phase 0 audit of `ChaunSh/baicizhan-mobile-original` (7.10.24) + `bcz.apk` (7.10.26) + local build environment + GitHub App OAuth Device Flow specification.

---

## 1. Executive Summary

Building **BetterBCZ** as an independent, lightweight Tauri 2 (Rust + React/TypeScript) cross-platform client for **Android (ARM64 APK)** and **Windows 11 (x64 NSIS EXE)** is **HIGHLY FEASIBLE**.

Key technical breakthroughs verified during Phase 0:
1. **100% Decoded Wire Protocol**: Baicizhan uses standard Apache Thrift **`TCompactProtocol`** wrapped in 4-byte big-endian **`TFramedTransport`**, gzip-compressed over HTTPS `POST {host}{rpc_path}/{method}/{epoch_ms}` with URL-encoded Cookie metadata (`access_token`, device metadata) and automatic primary (`*.baicizhan.com`) / fallback (`*.bczeducation.cn`) host routing. No proprietary binary encryption or obfuscated signature layer was found in `TEnhancedHttpClient`.
2. **100% Decoded `ZPAK` Resource Container**: Word media packages (`.zpk`) use a custom little-endian `ZPAK` (`0x4b41505a`, version `0300`) format with a 128-byte header, 48-byte file entries, and standard `zlib` (`InflaterInputStream`) compression — cleanly implementable in ~100 lines of pure Rust (`flate2`).
3. **Dual Study Sync Architecture Identified**: Baicizhan 7.10.x supports both Classic (`UserStudyApiService.update_done_data` + `get_learned_words_list`) and Modern Round-Based (`GameApiService.start_round` -> `finish_round` / `submit_study_record` + `get_study_record`) cloud sync models depending on `UserLoginResult.game_mode`. BetterBCZ's architecture handles both faithfully rather than inventing a custom per-word schema.
4. **GitHub Private Release Auth Verified (Zero Secrets)**: GitHub's official **GitHub App OAuth 2.0 Device Flow** (`POST /login/device/code` + `POST /login/oauth/access_token`) and **Device-Flow Refresh Token Rotation** both officially omit `client_secret` and require no private key in the client, while enforcing repository-level `Contents: Read-only` permissions.

---

## 2. Environment & Repository Readiness

| Check | Status | Details |
|---|---|---|
| Rust Toolchain | **Ready** | `rustc 1.100.1`, targets `x86_64-pc-windows-msvc` and `aarch64-linux-android` pre-installed |
| Node.js / npm | **Ready** | `node v26.8.1`, `npm 11.19.0` |
| Android SDK / NDK / JDK | **Ready** | `ANDROID_HOME` (API 36/37, build-tools 36.0.0), `NDK 28.2.13676358`, `JDK 17` |
| GitHub CLI Auth | **Ready** | Logged in as `ChaunSh` (`repo`, `workflow`, `read:org`, `gist`) |
| Target Repo `ChaunSh/BetterBCZ` | **Action Needed** | Repository does not yet exist on GitHub (`Could not resolve to a Repository with the name 'ChaunSh/BetterBCZ'`). Per PART 1.2, BetterBCZ will not create an alternate-named repo; user confirmation will be requested to create `ChaunSh/BetterBCZ` as Private (or user may create it directly). |
| NSIS (`makensis`) / `cargo-tauri` | **Installable** | Tauri CLI will be installed via `@tauri-apps/cli` (devDependency); NSIS is automatically fetched by Tauri bundler on Windows (or installed via GitHub Actions on CI). |

---

## 3. Module-by-Module Feasibility & Risk Assessment

| Module | Feasibility | Risk Level | Key Technical Notes & Risks |
|---|---|---|---|
| **Thrift RPC Core (`TCompactProtocol` + `TFramedTransport` + Gzip)** | **High** | Low | Pure Rust implementation avoids heavy Thrift codegen dependencies, keeps APK/EXE tiny, and supports both Android & Windows identically. Must verify live against `passport.baicizhan.com` & `learn.baicizhan.com`. |
| **Phone + SMS Authentication** | **High** | Medium | `send_sms_verify_code(phone, 5)` + `login_with_phone` verified statically. **Risk**: Server-side risk control / image captcha (`get_img_captcha`/`verify_img_captcha` or H5 challenge) may trigger on new device IDs or repeated attempts. Mitigation: preserve full error code surfacing + official captcha/WebView fallback. |
| **Wordbooks, Bookshelf & Plans** | **High** | Low | Both v3/v4 catalog RPCs and `get_all_selected_book_plan_info` / `get_user_plans_bundle` / `select_book` / `select_game_book` schemas fully extracted. |
| **Core Learning Session & Quiz Types** | **High** | Medium | All 113 `QuestionType` IDs, 6 modes, audio policies, combo tiers, and spelling rules extracted. **Risk**: Exact client-side update formula for `StudyRecordItem.half_time` / `next_review_time` in `GameApiService` round mode and exact ZPK internal JSON (`meta.json` / `info.json`) keys need live read-only inspection on a real topic ZPK before any write test. |
| **Word Details (In-Session Wiki) & VIP Gating** | **High** | Low | `get_topic_resource_v2`, `get_word_root`, `get_exam_freq_config`, `get_mean_exam_stat`, `get_real_exam_stat`, `get_mean_exam_page`, and `StrategyApiService` quota/entitlement checks fully extracted. Standalone search explicitly omitted. |
| **Training Modules (Self-Test, Speed Listening, Walk Listen, Word Radio, PlusReview, Hard Review, AI Quiz, H5 Games)** | **Medium-High** | Medium | • Self-Test, Speed Listening, Walk Listen, Word Radio, Hard Review, PlusReview (meaning/listening/spelling/cloze), and H5 games are straightforward.<br>• **Risk 1 (`WordReadingFragment` & voice `AiQuiz`)**: Requires microphone recording + Baicizhan ASR (`asr.baicizhan.com` / `ai-hub.baicizhan.com`). Per PART 13.2, microphone must NOT be declared unless strictly required and requested on-demand; `AiQuizSubmitAnswerReq` also accepts `meaning` / `recognized_text`, while speech-based drills require live ASR token verification.<br>• **Risk 2 (`MatchReviewActivity`)**: `MatchTestLoader` Thrift endpoint path needs one more DEX check to confirm exact RPC method. |
| **Statistics & Study History** | **High** | Low | `get_calendar_daily_info`, `get_daka_base_info`, `win_streak_status`, `get_achievement`, `StudyHomeV2`, `PlansHomeBundle`, and official `memory-curve` H5 page cover all official metrics without inventing client-side formulas. |
| **Together Study (`一起背`) WebView + JS Bridge** | **Medium** | **High** | Entry URL (`https://group.baicizhan.com/study_together`), trusted domain regexes, `.baicizhan.com` cookie list, UA format, and JS Bridge interfaces (`bcz_system`, `bcz_baseInfo`, `bcz_pageJump`, `bcz_audioPlayer`) are all extracted.<br>**Risk**: Tauri 2 runs the main app inside a WebView; embedding a **second authenticated cross-origin WebView** with custom cookies, custom User-Agent, trusted-domain-only JS bridges, and external-link interception requires native platform adapters:<br>• **Windows**: Tauri 2 multi-webview (`WebviewWindowBuilder` / child `WebviewBuilder`) with WebView2 `ICoreWebView2CookieManager`, custom `User-Agent`, `initialization_script` gated strictly by origin check, and `on_navigation` policy.<br>• **Android**: Native Kotlin Tauri plugin hosting an embedded/modal Android `WebView` with `CookieManager`, custom `User-Agent`, `@JavascriptInterface` bridges strictly gated by `WhiteListMgr` origin check, and `shouldOverrideUrlLoading` routing external URLs to `ACTION_VIEW`. |
| **Android Daily Study Reminder** | **High** | Low | Native Kotlin Tauri plugin using `AlarmManager.setExactAndAllowWhileIdle` (with automatic fallback to `setAndAllowWhileIdle` when `SCHEDULE_EXACT_ALARM` is denied), `BroadcastReceiver` + `BOOT_COMPLETED` / `TIMEZONE_CHANGED` / `TIME_SET` rescheduling, on-demand `POST_NOTIFICATIONS` (API 33+), deep-link to today's study, and automatic cancellation once today's goal is completed. Zero foreground service. |
| **GitHub Release Module** | **High** | Low | Public repos via anonymous GitHub REST API; private repos via GitHub App Device Flow (client-only, no secret, read-only repo scope). Note: requires registering one public GitHub App (`BetterBCZ Release Reader`, Device Flow enabled, `Contents: Read-only`) whose public `Client ID` is configured (or user-overridable in settings). |

---

## 4. Open Unknowns Requiring Live Verification (Before Write Tests)

1. **Live Thrift Gateway Behavior**: Confirm `passport.baicizhan.com/rpc/unified_user_service` and `learn.baicizhan.com/rpc/user_study` accept our Rust `TCompactProtocol` + `TFramedTransport` + Gzip requests (read-only `check_access_token` / `get_profile` / `get_all_books_basic_info_v3`).
2. **Account `game_mode` Value & Live ZPK Payload**: Confirm whether the user's real account uses `game_mode = 0` (Classic) or `game_mode != 0` (Round/Game mode), and inspect one live `.zpk` archive fetched via `get_topic_resource_v2` to confirm the exact internal filenames (`meta.json`, image/audio filenames).
3. **`half_time` / `next_review_time` Client vs Server Responsibility**: Verify from `GameApiService` + `classes11.dex`/`classes12.dex` whether `start_round` / `finish_round` expects client-computed `half_time` or whether the server computes next intervals.
4. **Live `group.baicizhan.com/study_together` JS Bridge Calls**: Verify on Android WebView and Windows WebView2 which exact `bcz_system` / `bcz_baseInfo` / `bcz_pageJump` callbacks the live Together Study page invokes.
5. **Version Delta (`7.10.24` vs `7.10.26`)**: The reference repo is `7.10.24` while the workspace APK (`bcz.apk`) is `7.10.26`; core Thrift service schemas (`UnifiedUserService`, `UserStudyApiService`, `ResourceService`) are identical across both, with `7.10.26` adding `UserBookListInfoV4` / `GameApiService` / `StrategyApiService` evidence that was omitted from the 349-file `7.10.24` snapshot.
