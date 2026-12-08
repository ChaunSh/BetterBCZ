# BetterBCZ — Official Baicizhan API Catalog (`API_CATALOG.md`)

> **Evidence Sources**:
> - `ChaunSh/baicizhan-mobile-original` (Android `7.10.24` Smali snapshot)
> - `bcz.apk` (`com.jiongji.andriod.card` `7.10.26` DEX bytecode)
>
> **Verification Legend**:
> - `Unverified (Static)` — Extracted from APK/Smali; not yet executed against live servers.
> - `Verified (Read)` — Confirmed via live read-only request with user account.
> - `Verified (Write)` — Confirmed via live write request with explicit user consent.

---

## 1. Wire Protocol & Transport Specification

Extracted directly from `com.baicizhan.client.business.thrift.{a,b,f,h,l,m,n}` (`classes.dex`):

### 1.1 Thrift-over-HTTP Framing & Encoding
- **HTTP Method**: `POST`
- **URL Pattern**: `{base_host}{rpc_path}/{method_name}/{unix_timestamp_ms}`
  - Retry `0` (even attempts): primary host (`*.baicizhan.com`)
  - Retry `1` (odd attempts): fallback host (`*.bczeducation.cn`, if configured)
  - Example: `POST https://learn.baicizhan.com/rpc/user_study/get_all_books_basic_info_v3/1733591234567`
- **Thrift Protocol**: Apache Thrift **`TCompactProtocol`** (`Lorg/apache/thrift/protocol/TCompactProtocol;`)
- **Thrift Framing**: Standard **`TFramedTransport`** (`com.baicizhan.client.business.thrift.l`) — 4-byte big-endian signed `i32` length prefix (max `16,384,000` bytes) followed by the `TCompactProtocol` message frame.
- **Request Compression** (`com.baicizhan.client.business.thrift.f`): Gzip-compressed body with headers:
  - `Content-Type: application/x-thrift`
  - `Accept: application/x-thrift`
  - `Compress-Type: gzip`
  - `content-encoding: gzip`
- **User-Agent**: `bcz_app/android/{app_version} os_version/{os_version}` (e.g. `bcz_app/android/7.10.26 os_version/14`)
- **Authentication & Metadata Cookie Header** (`com.baicizhan.client.business.thrift.b`, `BaicizhanCookieInflator`):
  - Semicolon-space (`"; "`) separated `key=URLEncoder.encode(value, "utf-8")` pairs:
    - `access_token` (required for authenticated RPCs; omitted on login/SMS RPCs where `requireToken = false`)
    - `device_id`, `device_name` (`android/<model>`), `device_brand`, `device_version`, `os_version`, `version`, `app_name`, `channel`, `client_time` (ms), `serial` (`device_id` + `ddHHmmss`), `time_zone` (e.g. `Asia/Shanghai`)
- **Timeouts & Retry Defaults** (`com.baicizhan.client.business.thrift.m`, `n`):
  - Connect timeout: `3000ms`, Read timeout: `10000ms`, Default attempts: `2` (primary then fallback host).
- **Standard Thrift Exceptions** (present on all service `*_result` structs):
  - Field `0`: `success` (return payload)
  - Field `1`: `boom` (`SystemException { 1: from_service, 2: from_method, 3: code, 4: message }`)
  - Field `2`: `bomb` (`LogicException { 1: from_service, 2: from_method, 3: code, 4: message }`)

### 1.2 Service Host & Path Routing Table (`com.baicizhan.client.business.thrift.h` & `n`)

| RPC Path | Thrift Service | Primary Host | Fallback Host |
|---|---|---|---|
| `/rpc/unified_user_service` | `UnifiedUserService` | `https://passport.baicizhan.com` | `https://passport.bczeducation.cn` |
| `/rpc/user_study` | `UserStudyApiService` | `https://learn.baicizhan.com` | `https://learn.bczeducation.cn` |
| `/rpc/resource_api` | `ResourceService` | `https://resource.baicizhan.com` | `https://resource.bczeducation.cn` |
| `/rpc/game` | `GameApiService` | `https://game.baicizhan.com` | *(none)* |
| `/rpc/user_book` | `UserBookService` | `https://booklist.baicizhan.com` | `https://booklist.bczeducation.cn` |
| `/rpc/strategy` | `StrategyApiService` | `https://strategy.baicizhan.com` | *(none)* |
| `/rpc/bcz_system` | `BczSystemApiService` | `https://system.baicizhan.com` | `https://system.bczeducation.cn` |
| `/rpc/pk` | `PkApiService` | `https://pk.baicizhan.com` | `https://pk.bczeducation.cn` |
| `/rpc/activity` | `UserActivityApiService` | `https://activity.baicizhan.com` | `https://activity.bczeducation.cn` |
| `/rpc/assistant` | `UserAssistantApiService` | `https://assistant.baicizhan.com` | `https://assistant.bczeducation.cn` |
| `/rpc/notify` | `NotifyService` | `https://notify.baicizhan.com` | `https://notify.bczeducation.cn` |

---

## 2. Authentication APIs (`UnifiedUserService` — `/rpc/unified_user_service`)

| API Name | Endpoint / RPC | Protocol | Auth | Request Model | Response Model | Side Effect | Evidence | Verification | Confidence |
|---|---|---|---|---|---|---|---|---|---|
| Send SMS Verify Code | `send_sms_verify_code` | Thrift | Unauthenticated | `1: phone (string)`, `2: verify_type (i32)` (`5=LOGIN_OR_REG`, `6=SECURITY_VERIFICATION`, `7=NEW_BINDING`) | `void` (throws `SystemException`/`LogicException`) | **Write (Sends SMS)** | `UnifiedUserService`, `SmsCaptcha`, `Lfm/y;.U` | `Unverified (Static)` | High |
| Phone SMS Login | `login_with_phone` | Thrift | Unauthenticated | `1: request (PhoneLoginRequest { 1: verify_code_request (PhoneVerifyCodeRequest { 1: phone, 2: verify_code }), 3: device (string) })` | `UserLoginResult { 1: access_token, 2: is_new_user, 3: email, 4: public_key, 5: last_device, 6: unique_id, 7: phone, 8: force_bind_phone, 9: role_new, 10: role, 11: game_mode }` | **Write (Auth Session)** | `UnifiedUserService`, `Lfm/y;.O` | `Unverified (Static)` | High |
| Validate Access Token | `check_access_token` | Thrift | Cookie `access_token` | `1: device (string)` | `AccessTokenCheckResult { 1: access_token, 2: last_device, 3: is_new_user }` | **Read** | `UnifiedUserService` | `Unverified (Static)` | High |
| Get User Profile | `get_profile` | Thrift | Cookie `access_token` | *(empty)* | `UserProfile { 1: nickname, 2: gender_id, 3: avatar, 4: unique_id }` | **Read** | `UnifiedUserService` | `Unverified (Static)` | High |
| Get Account Bindings | `get_bind_info` | Thrift | Cookie `access_token` | *(empty)* | `List<UserBindInfo { 1: provider, 2: openid, 3: unionid, 4: nickname }>` | **Read** | `UnifiedUserService` | `Unverified (Static)` | High |
| Image Captcha Fetch/Verify | `get_img_captcha` / `verify_img_captcha` | Thrift | Unauthenticated / Cookie | `SendCaptchaAction` / `(phone, code, id, action)` | `ImgCaptcha` / `bool` | **Read / Write** | `UnifiedUserService` | `Unverified (Static)` | Medium |

---

## 3. Classic Study, Books, Calendar & Daka APIs (`UserStudyApiService` — `/rpc/user_study`)

### 3.1 Read-Only Endpoints

| API Name | Endpoint / RPC | Protocol | Auth | Request Model | Response Model | Side Effect | Evidence | Verification | Confidence |
|---|---|---|---|---|---|---|---|---|---|
| All Books Catalog v3 | `get_all_books_basic_info_v3` | Thrift | Cookie `access_token` | *(empty)* | `UserBookListInfo { 1: books_info, 2: categories_info, 3: levels_info, 4: all_tops }` | **Read** | `UserStudyApiService` | `Unverified (Static)` | High |
| All Books Catalog v4 | `get_all_books_basic_info_v4` | Thrift | Cookie `access_token` | `1: with_book_info (bool)`, `12: with_book_shelf (bool)` | `UserBookListInfoV4 { 1: books_info, 2: book_shelf, 3: grade_node_id, 4: book_last_updated_at, 5: book_shelf_last_updated_at }` | **Read** | `UserStudyApiService` (`classes14.dex`) | `Unverified (Static)` | High |
| Book Description | `get_book_description` | Thrift | Cookie `access_token` | `1: book_id (i32)` | `string` | **Read** | `UserStudyApiService` | `Unverified (Static)` | High |
| Selected Book Plans | `get_all_selected_book_plan_info` | Thrift | Cookie `access_token` | *(empty)* | `List<SelectBookPlanInfo { 1: book_id, 2: learned_words_count, 3: group_id, 4: daily_plan_count, 5: review_plan_count, 6: mastered, 7: book_group, 8: count_per_round }>` | **Read** | `UserStudyApiService` | `Unverified (Static)` | High |
| User Plans Bundle | `get_user_plans_bundle` | Thrift | Cookie `access_token` | *(empty)* | `UserPlansBundle { 1: active_book_ids, 2: active_updated_at, 3: library }` | **Read** | `UserStudyApiService` (`classes14.dex`) | `Unverified (Static)` | High |
| Study Home v2 | `get_study_home_v2` | Thrift | Cookie `access_token` | `1: book_id (i32)` | `StudyHomeV2 { 1: book_status, 2: home (StudyHome { progress, today_progresss, learning_button, review_button }) }` | **Read** | `UserStudyApiService` (`classes14.dex`) | `Unverified (Static)` | High |
| User Basic Info v2 | `user_basic_info_v2` | Thrift | Cookie `access_token` | *(empty)* | `UserBasicInfoPlusV2` / `UserBasicInfoV2` (includes `current_word_level_id`, `nickname`, `avatar`, `member`) | **Read** | `UserStudyApiService` (`classes7.dex`) | `Unverified (Static)` | High |
| Book Roadmap v2 | `roadmap_by_word_level_v2` | Thrift | Cookie `access_token` | `1: book_id (i32)` | `List<UserRoadMapElementV2 { 1: topic_id, 2: word_level_id, 3: tag_id, 4: options (list<i32>) }>` | **Read** | `UserStudyApiService`, `SchedulePrepareObservables` | `Unverified (Static)` | High |
| Learned Words List | `get_learned_words_list` | Thrift | Cookie `access_token` | `1: book_id (i32)` | `List<UserLearnedWordInfo { 1..12: topic_id, score, used_time, wrong_times, done_times, span_days, update_days, created_at, spell_score, listening_score, chn_score, review_round }>` | **Read** | `UserStudyApiService`, `LearnRecordManager` | `Unverified (Static)` | High |
| Word List Status | `get_word_list_status` | Thrift | Cookie `access_token` | `1: book_id (i32)` | `List<WordListItem { 1: topic_id, 2: mastered, 3: modify_time, 4: cut, 5: next_review_day, 6: status }>` | **Read** | `UserStudyApiService` | `Unverified (Static)` | High |
| User Study Config | `get_user_study_config` | Thrift | Cookie `access_token` | *(empty)* | `UserStudyConfig { 1: fast_mode, 2: chn_mode, 3: listening_mode, 4: spell_mode, 5: extra_config, 6: is_pi_mode }` | **Read** | `UserStudyApiService` | `Unverified (Static)` | High |
| Win Streak Status | `win_streak_status` | Thrift | Cookie `access_token` | `1: client_date (i32, YYYYMMDD)` | `WinStreakStatus { 1: enable, 2: win_streak_days, 3: latest_win_streak_date, 4: enableExperienceRanking, 5: taskStatus, ... }` | **Read** | `UserStudyApiService`, `WinningStreakBarView` | `Unverified (Static)` | High |
| Calendar Daily Info | `get_calendar_daily_info` | Thrift | Cookie `access_token` | `1: date (i32)`, `2: page_offset (i32)`, `3: page_size (i32)` | `CalendarDailyInfo { 1: state, 2: hint, 3: daily_word_count, 4: words (List<CalendarDailyWord>), 5: resign_state, 6: resign_message }` | **Read** | `UserStudyApiService` (`classes14.dex`) | `Unverified (Static)` | High |
| Daka Base Info | `get_daka_base_info` | Thrift | Cookie `access_token` | `1: begin_date (UserDakaDate)`, `2: end_date (UserDakaDate)` | `UserDakaBaseInfo { 1: total_daka_days, 2: daka_dates (List<UserDakaDate>) }` | **Read** | `UserStudyApiService` (`classes14.dex`) | `Unverified (Static)` | High |
| Training Page Resources | `get_train_page_resource` | Thrift | Cookie `access_token` | *(empty)* | `TrainPageResources { 1: enable, 2: outerResource, 3: resources, 4: banner, 5: banners }` | **Read** | `UserStudyApiService` (`classes14.dex`) | `Unverified (Static)` | High |
| User Achievement | `get_achievement` | Thrift | Cookie `access_token` | *(empty)* | `UserAchievement` | **Read** | `UserStudyApiService` | `Unverified (Static)` | High |
| Paid Books List | `get_payed_books` | Thrift | Cookie `access_token` | *(empty)* | `List<...>` | **Read** | `UserStudyApiService`, `SwitchScheduleFragment` | `Unverified (Static)` | High |

### 3.2 Write Endpoints (Require User Consent for Dev Testing)

| API Name | Endpoint / RPC | Protocol | Auth | Request Model | Response Model | Side Effect | Evidence | Verification | Confidence |
|---|---|---|---|---|---|---|---|---|---|
| **Select Book / Update Plan** | `select_book` | Thrift | Cookie `access_token` | `1: book_id`, `2: daily_plan_count`, `3: review_plan_count`, `4: mode`, `5: group_count` (all `i32`) | `UserSelectedBookInfo` | **Write (Plan)** | `UserStudyApiService` (`classes14.dex`) | `Unverified (Static)` | High |
| **Set Active Plans** | `set_active_plans` | Thrift | Cookie `access_token` | `1: book_ids (list<i32>)` | `SetActivePlansRsp { 1: book_ids, 2: updated_at }` | **Write (Plan)** | `UserStudyApiService` (`classes14.dex`) | `Unverified (Static)` | High |
| **Submit Classic Study Records** | `update_done_data` | Thrift | Cookie `access_token` | `1: last_sync_at (i64 Unix seconds)`, `2: arr_done_records (list<UserDoneWordRecord { 1: word_topic_id, 2: current_score, 3: span_days, 4: used_time, 5: done_times, 6: wrong_times, 7: is_first_do_at_today, 8: tag_id, 9: spell_score, 10: listening_score, 11: chn_score, 12: review_round }>)`, `3: current_word_level_id (i32)`, `4: is_today_completed (bool)` | `i32` | **Write (Study Record)** | `UserStudyApiService`, `LearnRecordManager$g.l` (`classes12.dex`, `classes14.dex`) | `Unverified (Static)` | High |
| **Submit Daily Check-in (Daka)** | `user_daka_v2` | Thrift | Cookie `access_token` | `1: daka_request (UserDakaRequest { 1: book_id, 2: count, 3: daka_dates, 4: timezone, 5: client_date, 6: poster_topic_ids })` | `UserDakaShareInfo` | **Write (Account/Daka)** | `UserStudyApiService` (`classes14.dex`) | `Unverified (Static)` | High |
| **Submit Win Streak Records** | `submit_win_streak_records` | Thrift | Cookie `access_token` | `1: client_date (i32 yyyyMMdd)`, `2: win_streak_dates (list<i32 yyyyMMdd>)` | `void` (refresh via `win_streak_status`) | **Write (Streak)** | `WinningStreakImpl` (`classes12.dex`, `classes14.dex`; 5-word daily threshold) | `Unverified (Static)` | High |
| **Kill Words (斩)** | `cut_word_list` | Thrift | Cookie `access_token` | `1: book_id (i32)`, `2: topic_ids (list<i32>)` | `list<...>` | **Write (Study Record)** | `UserStudyApiService` | `Unverified (Static)` | High |
| **Unkill Words** | `cancel_cut_word_list` | Thrift | Cookie `access_token` | `1: book_id (i32)`, `2: topic_ids (list<i32>)` | `list<...>` | **Write (Study Record)** | `UserStudyApiService` | `Unverified (Static)` | High |
| **Relearn Words** | `relearn_word_list` | Thrift | Cookie `access_token` | `1: book_id (i32)`, `2: topic_ids (list<i32>)` | `list<...>` | **Write (Study Record)** | `UserStudyApiService` | `Unverified (Static)` | High |
| **Reset Book Progress** | `reset_done_score_data` | Thrift | Cookie `access_token` | `1: book_id (i32)` | `i32` | **Write (Destructive Plan/Study)** | `UserStudyApiService` | `Unverified (Static)` | High |
| **Delete Book Progress** | `delete_done_score_data` | Thrift | Cookie `access_token` | `1: book_id (i32)` | `i32` | **Write (Destructive Plan/Study)** | `UserStudyApiService` | `Unverified (Static)` | High |
| **Study Mode Settings** | `set_study_{chn,listening,spell,fast}_mode` / `set_study_extra_config` | Thrift | Cookie `access_token` | `1: mode (i32)` / `string` | `i32` | **Write (Account Setting)** | `UserStudyApiService` | `Unverified (Static)` | High |
| **Collect / Favorite Words** | `add_collect_words` / `delete_collect_words` | Thrift | Cookie `access_token` | `(list<i32>, i64)` | `i32` | **Write (Account Data)** | `UserStudyApiService` | `Unverified (Static)` | High |

---

## 4. Modern Round-Based Study & AI Quiz APIs (`GameApiService` — `/rpc/game`)

> **Critical Architectural Finding**: Baicizhan 7.10.x accounts with `game_mode != 0` (`UserLoginResult.game_mode`) use **round-based** session synchronization via `GameApiService` on `https://game.baicizhan.com/rpc/game` rather than standalone per-word `update_done_data` calls. BetterBCZ MUST detect `game_mode` and follow the exact server model.

### 4.1 Read-Only Endpoints

| API Name | Endpoint / RPC | Protocol | Auth | Request Model | Response Model | Side Effect | Evidence | Verification | Confidence |
|---|---|---|---|---|---|---|---|---|---|
| Multi-Plan Home Bundle | `home_v2` | Thrift | Cookie `access_token` | *(empty)* | `PlansHomeBundle { 1: user_data_info, 2: basic_info, 3: active_plans, 4: plan_infos }` | **Read** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| Game Home (Per Book) | `game_home` | Thrift | Cookie `access_token` | `1: book_id (i32)` | `GameHomeInfo { 1: user_data_info, 2: plan_info, 3: basic_info }` | **Read** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| Multi-Book Sync Info | `multi_book_sync_info` | Thrift | Cookie `access_token` | `1: book_ids (list<i32>)` | `MultiBookSyncInfo { 1: active_plans_updated_at, 2: active_book_versions, 3: server_time, 4: settings_version, 5: user_data_info, 6: sentence_sku_id }` | **Read** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| Game Roadmap | `get_roadmap` | Thrift | Cookie `access_token` | `1: book_id (i32)` | `RoadmapInfo { 1: topic_ids, 2: version, 3: cake_modules, 4..6: chain_learning_* }` | **Read** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| Get Study Records | `get_study_record` | Thrift | Cookie `access_token` | `StudyRecordReq { 1: book_id, 2: study_record (bool), 3: word_ability (bool) }` | `StudyRecrodRsp { 1: study_records (List<StudyRecordItem>), 2: ability, 4: version (i64) }` | **Read** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| Pull Settings | `pull_settings` | Thrift | Cookie `access_token` | *(empty)* | `SyncSettingsRsp { 1: entries, 2: settings_version }` | **Read** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| AI Quiz 30d Accuracy & History | `ai_quiz_get_accuracy_30d`, `ai_quiz_get_history` | Thrift | Cookie `access_token` | *(empty)* / `cursor (i64)` | `AiQuizAccuracyRsp`, `AiQuizHistoryRsp` | **Read** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |

### 4.2 Write Endpoints (Require User Consent for Dev Testing)

| API Name | Endpoint / RPC | Protocol | Auth | Request Model | Response Model | Side Effect | Evidence | Verification | Confidence |
|---|---|---|---|---|---|---|---|---|---|
| **Start Study Round** | `start_round` | Thrift | Cookie `access_token` | `RoundReq { 1: book_id, 2: words (List<RoundWordItem>), 3: study_record_version (i64), 4: round_time, 5: round_type, 6: round_cate }` | `RoundRsp { 1: round_info (RoundInfo { round_id, round_cate, life_count, words, round_type, round_time }), 2: plan_version, 3: round_contiue, 4: energy_info }` | **Write (Round State)** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| **Finish Study Round** | `finish_round` | Thrift | Cookie `access_token` | `FinishRoundReq { 1: round_id, 2: local_version (i64), 3: words (List<StudyRecordItem>), 4: study_score, 5: combo, 6: correctRate, 7: life_count, 8: cake_spell_challenge }` | `FinishRoundRsp { 1: award, 2: award_box, 3: study_record_versin, 4: plan_version, 5: user_data_info, 6: plan_info, ... }` | **Write (Study Record)** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| **Submit Study Record Batch** | `submit_study_record` | Thrift | Cookie `access_token` | `SubmitRecordReq { 1: local_version (i64), 2: book_id, 3: words (List<StudyRecordItem>) }` | `new_version (i64)` | **Write (Study Record)** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| **Discard Round** | `discard_round` | Thrift | Cookie `access_token` | `1: round_id (string)` | `i64` | **Write (Round State)** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| **Select Game Book** | `select_game_book` | Thrift | Cookie `access_token` | `(book_id: i32, daily_count: i32)` | `UserPlanInfo` | **Write (Plan)** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| **Sync Combo** | `sync_combo` | Thrift | Cookie `access_token` | `ComboReq { 1: combo, 2: resetAt, 3: consumed, 4: claimed }` | `ComboInfo` | **Write (Study State)** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| **Finish Hard Review Round** | `finish_hardreview_round` | Thrift | Cookie `access_token` | `FinishHardReviewRoundReq { 1: data (List<HardReviewRoundItem>) }` | `RoundAwardInfo` | **Write (Training Record)** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |
| **AI Quiz Start & Submit** | `ai_quiz_start_session`, `ai_quiz_submit_answer` | Thrift | Cookie `access_token` | `AiQuizStartSessionReq` / `AiQuizSubmitAnswerReq` | `AiQuizSessionInfo` / `AiQuizSubmitAnswerRsp` | **Write (Training Record)** | `GameApiService` (`classes13.dex`) | `Unverified (Static)` | High |

---

## 5. Word Resource, Media, Exam & Radio APIs (`ResourceService` — `/rpc/resource_api`)

All core `ResourceService` endpoints used by BetterBCZ are **Read-Only**:

| API Name | Endpoint / RPC | Protocol | Auth | Request Model | Response Model | Side Effect | Evidence | Verification | Confidence |
|---|---|---|---|---|---|---|---|---|---|
| Topic Resource v2 | `get_topic_resource_v2` | Thrift | Cookie `access_token` | `1: key (TopicKey { 1: topic_id, 2: word_level_id, 3: tag_id })`, `2: channel (i32 enum)`, `3..7: with_zpk/with_dict/with_dict_wiki/with_media/with_similal_words (bool)` | `TopicResourceV2 { 1: zpk_info, 2: dict, 3: dict_wiki, 4: media, 5: similar_words }` | **Read** | `ResourceService` | `Unverified (Static)` | High |
| Topic Resource v3 | `get_topic_resource_v3` | Thrift | Cookie `access_token` | `1: topicId (i32)` | `string` (JSON/encoded payload — verify live) | **Read** | `ResourceService` | `Unverified (Static)` | Medium |
| Batch ZPK Infos | `get_zpk_infos` | Thrift | Cookie `access_token` | `1: keys (List<TopicKey>)` | `List<ZpkInfo { 1: topic_key, 2: zpk_uri, 3: zpk_md5, 4: zpk_size, 5: zpk_version }>` | **Read** | `ResourceService` | `Unverified (Static)` | High |
| Batch Word Media | `get_media_by_topic_ids` | Thrift | Cookie `access_token` | `1: topic_ids (List<i32>)` | `List<WordMedia>` | **Read** | `ResourceService` | `Unverified (Static)` | High |
| Book Resource Update Info | `get_book_resource_update_info` | Thrift | Cookie `access_token` | `1: word_level_id (i32)` | `BookResourceUpdateInfo` | **Read** | `ResourceService` | `Unverified (Static)` | High |
| Word Root & Affix | `get_word_root` | Thrift | Cookie `access_token` | `1: topic_id (i32)` | `WordRootRes { 1: roots, 4: word_pack_list }` *(IDs 2, 3 skipped)* | **Read** | `ResourceService` | `Unverified (Static)` | High |
| Exam Freq & Real Exam | `get_exam_freq_config`, `get_real_exam_stat`, `get_mean_exam_stat`, `get_mean_exam_page` | Thrift | Cookie `access_token` | `()` / `(book_id, topic_id)` / `(topic_id)` / `(chn_mean_id, exam_id, page, page_size, section, region)` | `List<ExamFreqConfig>`, `BookConfig`, `List<MeanExamStat>`, `MeanExamPage` | **Read** | `ResourceService`, `Wiki*Delegate` | `Unverified (Static)` | High |
| Hard Review Words & Data | `get_hardreview_words`, `get_hardreview_data` | Thrift | Cookie `access_token` | `HardReviewWordsReq { 1: book_id, 2: limit }` / `HardReviewReq { 1: topic_ids }` | `List<HardReviewWordItem>`, `List<HardReviewDataItem>` | **Read** | `ResourceService` | `Unverified (Static)` | High |
| Word Radio Topics | `get_word_radio_topics` | Thrift | Cookie `access_token` | `WordRadioTopicReq { 1: book_id (i64), 2: page_size, 3: page }` | `WordRadioTopicPage { 1: total, 2: page, 3: page_size, 4: items }` | **Read** | `ResourceService` | `Unverified (Static)` | High |
| Chain Learning Phrases | `get_chain_learning_phrases` | Thrift | Cookie `access_token` | `(List<i32>, List<i32>)` | `List<...>` | **Read** | `ResourceService` | `Unverified (Static)` | Medium |
| Phrase Match Testlib (`BSUsers` `/rpc/users`) | `get_word_friends_info`, `redo_word_friend`, `save_word_friend_done_record` | Thrift | Cookie `access_token` | `(book_id: i32)` / `()` / `(book_id: i32, List<...>)` | JSON `MatchTestlib` string / `i32` | **Read / Write** | `MatchTestLoader`, `BSUsers$Client` (`classes12.dex`, `classes13.dex`) | `Unverified (Static)` | High |

---

## 6. Entitlements, System Config, WebView & Media CDN Endpoints

| API Name | Endpoint / URL | Protocol | Auth | Purpose | Side Effect | Verification |
|---|---|---|---|---|---|---|
| VIP / Book Entitlements | `StrategyApiService.get_user_entitlement_infos`, `get_user_member_info`, `query_card_point_free_count`, `consume_card_point_free_count` (`/rpc/strategy`) | Thrift | Cookie `access_token` | Official VIP & free-trial quota checks (`CardPointScene.General`: `word_root_affix`, `real_exam`, `synonym_replacement`, `word_collocations`) | **Read / Quota Consume** | `Unverified (Static)` |
| System Config & Domain Whitelist | `BczSystemApiService.check_infos`, `get_domain_whitelist`, `get_domain_blacklist`, `get_switches` (`/rpc/bcz_system`) | Thrift | Cookie `access_token` | Host routing & WebView trusted domains | **Read** | `Unverified (Static)` |
| Together Study Web App | `https://group.baicizhan.com/study_together` | HTTPS WebView | Official Cookies + UA + JS Bridge | 「一起背」embedded official web page | Interactive Web | `Unverified (Static)` |
| Training Ground / H5 Games | `https://learn.baicizhan.com/training_ground/`, `https://learn.baicizhan.com/4x4/`, `https://pk.baicizhan.com/pages/challenge/index.html`, `https://reading.baicizhan.com/h5/fe-incentive-system/index/{snatch-word/landing,word-elimination-practice/}` | HTTPS WebView | Official Cookies + UA + JS Bridge | H5 training games | Interactive Web | `Unverified (Static)` |
| Memory Curve Web App | `https://learn.baicizhan.com/memory-curve/?bookId={id}` | HTTPS WebView | Official Cookies + UA | Official memory curve visualization | **Read** | `Unverified (Static)` |
| Media & ZPK CDNs | `https://7n.bczcdn.com/`, `https://vol.bczcdn.com/`, `https://word.bczcdn.com/r/` | HTTPS GET | Public CDN / URI from RPC | On-demand `.zpk`, `.mp3`, `.m4a`, `.jpg`, `.mp4` assets | **Read** | `Unverified (Static)` |
| GitHub Releases API | `https://api.github.com/repos/{owner}/{repo}/releases` & GitHub App Device Flow (`https://github.com/login/device/code`, `https://github.com/login/oauth/access_token`) | HTTPS JSON | Public: none; Private: `Authorization: Bearer ghu_...` | Manual release inspection & asset download | **Read** | `Verified (Official Docs)` |
