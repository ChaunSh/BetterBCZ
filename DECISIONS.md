# BetterBCZ — Architecture Decision Records (`DECISIONS.md`)

## ADR-001: Pure-Rust `TCompactProtocol` + `TFramedTransport` Engine
- **Status**: Accepted
- **Context**: Baicizhan uses Apache Thrift `TCompactProtocol` over 4-byte framed gzip HTTP (`POST {host}{rpc_path}/{method}/{ms}`). Generating full Rust Thrift stubs from third-party compilers adds build-time native tool dependencies (`thrift` binary) and bloats binary size with unused services.
- **Decision**: Implement a clean, well-tested, zero-codegen `TCompactProtocol` encoder/decoder + `TFramedTransport` + gzip HTTP client in `src-tauri/src/thrift/`.
- **Consequences**: Tiny binary footprint, zero external IDL compiler needed in CI or on Windows/Android, complete control over exact field IDs, optional fields, and `SystemException`/`LogicException` decoding.

## ADR-002: Dual Cloud Study Sync Engine (Classic + Round/Game Mode)
- **Status**: Accepted
- **Context**: Phase 0 APK analysis revealed Baicizhan 7.10.x switches between Classic (`UserStudyApiService.update_done_data`) and Round-Based (`GameApiService.start_round` -> `finish_round` / `submit_study_record`) based on `UserLoginResult.game_mode`.
- **Decision**: Implement both sync engines in `src-tauri/src/api/` and dispatch dynamically according to the account's server-reported `game_mode` and book plan metadata.
- **Consequences**: Preserves 100% official cloud data compatibility without inventing a client-specific per-word progress model.

## ADR-003: Pure-Rust `ZPAK` v0300 Binary Reader
- **Status**: Accepted
- **Context**: `bcz.apk` (`Lqf/e`) confirmed `.zpk` word packages are NOT standard ZIP files, but a custom little-endian `ZPAK` (`0x4b41505a`, version `0300`) archive format with 128-byte headers, 48-byte entries, and zlib compression.
- **Decision**: Build an independent Rust `ZPAK` parser using `flate2` and expose extracted images/audio to the frontend via a Tauri custom asset protocol (`bcz-zpk://`) or short-lived cache.
- **Consequences**: Works identically on Android and Windows with zero native C/JNI libraries and zero pre-downloading of full books.

## ADR-004: Material 3 Expressive Design System via CSS Custom Properties + Pure React
- **Status**: Accepted
- **Context**: Need Material 3 Expressive aesthetics (expressive shape scales, motion curves, tonal surfaces, Android dynamic color + 6 Windows accent presets) while minimizing bundle size and dependency count.
- **Decision**: Implement a dedicated Material 3 Expressive token engine (`src/theme/tokens.ts` + `src/theme/m3e.css`) using tonal palettes (HCT/tonal derivation), expressive border radii, spring motion tokens, and lightweight React primitives instead of pulling heavy multi-megabyte UI suites.
- **Consequences**: Fast startup, tiny bundle size, zero hardcoded component colors, exact control over phone/tablet split-pane and desktop sidebar layouts.

## ADR-005: GitHub Release Private Repo Auth via GitHub App Device Flow
- **Status**: Accepted
- **Context**: BetterBCZ has no custom backend (PART 4.3), cannot embed a Client Secret or Private Key, cannot require users to paste a PAT, and must use minimal repository-scoped read-only permissions (PART 12.2).
- **Decision**: Use GitHub's official **GitHub App OAuth 2.0 Device Flow** (`POST https://github.com/login/device/code` -> user approves in browser -> poll `POST https://github.com/login/oauth/access_token` with `client_id` only) + secret-less refresh token rotation (`grant_type=refresh_token`). Public repositories use unauthenticated REST requests.
- **Consequences**: Zero secrets in binary, strict repository-scoped `Contents: Read-only` permission, compliant with GitHub's official public-client security model.

## ADR-006: Platform-Native Authenticated WebView for Together Study (`一起背`)
- **Status**: Accepted
- **Context**: `https://group.baicizhan.com/study_together` requires `.baicizhan.com` auth cookies, custom `bcz_app_android/...` User-Agent, and JS bridges (`bcz_system`, `bcz_baseInfo`, `bcz_pageJump`, `bcz_audioPlayer`) restricted to official domains. An `<iframe>` cannot inject cross-origin cookies, override User-Agent, or isolate JS bridges safely.
- **Decision**:
  - **Windows**: Dedicated Tauri 2 WebView2 window (`WebviewWindowBuilder`) with origin-checked `initialization_script` JS bridge shims, `on_navigation` whitelist enforcement (external links open in system browser), and WebView2 CookieManager injection.
  - **Android**: Native Kotlin Tauri plugin opening an official-domain-locked Android `WebView` with `CookieManager`, custom UA, origin-checked `@JavascriptInterface` bridges, and `ACTION_VIEW` external link handoff.
- **Consequences**: Full parity with official `BczWebFragment` without exposing tokens or bridges to untrusted domains.

## ADR-007: Android-Only Daily Reminder Plugin & Zero-Background Windows Policy
- **Status**: Accepted
- **Context**: PART 11 requires Android exact-alarm daily reminders with boot recovery and automatic cancellation on study completion, while strictly forbidding Windows notifications, tray residency, and background processes.
- **Decision**: Compile Android reminder scheduling strictly under `#[cfg(target_os = "android")]` backed by a Kotlin `AlarmManager` + `BroadcastReceiver` plugin. On Windows, closing the main window immediately exits the process (`RunEvent::ExitRequested` without preventing exit), with zero notification/tray code linked.
- **Consequences**: Guaranteed zero background footprint on Windows and full system-level reliability on Android 12+.
