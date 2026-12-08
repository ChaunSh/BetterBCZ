# BetterBCZ — Reverse Engineering Evidence Map (`REVERSE_ENGINEERING_MAP.md`)

> **Clean-Room Rule**: This document maps observed protocol facts, data structures, and behavioral specifications from Baicizhan Android `7.10.24` (`ChaunSh/baicizhan-mobile-original`) and `7.10.26` (`bcz.apk`, `com.jiongji.andriod.card`) to BetterBCZ's independent Rust and TypeScript modules. No Smali, decompiled source code, or APK assets are copied into BetterBCZ.

---

## 1. Network, Thrift Wire Protocol & ZPAK Resources

| Original Class / Method | Evidence File / DEX | Key Observed Behavior | BetterBCZ Implementation Module | Test Basis |
|---|---|---|---|---|
| `com.baicizhan.client.business.thrift.l` (`encodeFrameSize`, `decodeFrameSize`, `readFrame`, `flush`) | `bcz.apk` `classes.dex` | 4-byte big-endian `TFramedTransport` framing (max frame `16,384,000` bytes) | `src-tauri/src/thrift/transport.rs` | Unit tests for frame encode/decode & max-length guard |
| `com.baicizhan.client.business.thrift.n.a()` | `bcz.apk` `classes.dex` | Uses `TCompactProtocol` over `TFramedTransport` + `TEnhancedHttpClient`; maps `/rpc/*` paths to service client factories | `src-tauri/src/thrift/compact.rs`, `src-tauri/src/thrift/client.rs` | Compact protocol round-trip unit tests (varint, zigzag, field deltas, structs, lists, maps, exceptions) |
| `com.baicizhan.client.business.thrift.m` (`flush`, `a`) + `f` (`intercept`) + `a` (`a`) | `bcz.apk` `classes.dex` | `POST {host}{rpc_path}/{method}/{epoch_ms}`, Gzip-compressed body, `Content-Type/Accept: application/x-thrift`, `Compress-Type/content-encoding: gzip`, `User-Agent: bcz_app/android/{ver} os_version/{os}`, `Cookie` header; primary/fallback host alternation across retries | `src-tauri/src/thrift/http.rs` | Unit tests for URL formatting, gzip body, headers, host fallback; live read-only smoke test |
| `com.baicizhan.client.business.thrift.b` (`BaicizhanCookieInflator`) & `h` (Host Router) | `bcz.apk` `classes.dex` | Builds URL-encoded `; `-joined cookie string (`access_token`, `device_id`, `device_name`, `version`, `os_version`, `app_name`, `channel`, `client_time`, `serial`, `time_zone`); maps all 15+ RPC prefixes to `*.baicizhan.com` / `*.bczeducation.cn` | `src-tauri/src/thrift/cookies.rs`, `src-tauri/src/thrift/hosts.rs` | Unit tests for cookie formatting & URL encoding; redaction tests verifying token never enters logs |
| `com.baicizhan.client.business.util.ZpkConfig`, `ZpkGlideDataFetcher`, `Lqf/e`, `Lqf/e$a`, `Lqf/e$b`, `Lqf/b` | `bcz.apk` `classes12.dex` | Custom little-endian `ZPAK` binary archive: magic `0x4b41505a` (`ZPAK`), version `0x30303330` (`0300`), 128-byte `PackageHeader`, 48-byte `FileEntry`, optional zlib (`InflaterInputStream`) per entry/filenames | `src-tauri/src/zpk/mod.rs` | Synthetic ZPAK fixture unit tests + live `.zpk` parse verification |

---

## 2. Authentication & Session Lifecycle

| Original Class / Method | Evidence File / DEX | Key Observed Behavior | BetterBCZ Implementation Module | Test Basis |
|---|---|---|---|---|
| `com.baicizhan.main.auth.AccountVerificationActivity`, `SmsCaptcha`, `Lfm/y;.U` | `features/account/AccountVerificationActivity.smali`, `bcz.apk` `classes12.dex` | SMS verification types: `LOGIN_OR_REG = 5`, `SECURITY_VERIFICATION = 6`, `NEW_BINDING = 7`; calls `UnifiedUserService.send_sms_verify_code(phone, verify_type)` | `src-tauri/src/api/auth.rs`, `src/pages/LoginPage.tsx` | Phone validation unit test; live SMS login test on user device |
| `Lfm/y;.O`, `UnifiedUserService.login_with_phone`, `PhoneLoginRequest`, `UserLoginResult` | `features/private-api/unified_user_service/*.smali`, `classes12.dex` | Sends `PhoneLoginRequest { verify_code_request: { phone, verify_code }, device: uniqueDeviceId }`; receives `access_token`, `unique_id`, `phone`, `game_mode`, `role` | `src-tauri/src/api/auth.rs`, `src-tauri/src/storage/credentials.rs` | Thrift wire serialization test; live login + session restore verification |
| `UnifiedUserService.check_access_token`, `get_profile`, `get_bind_info` | `features/private-api/unified_user_service/*.smali` | Validates saved `access_token` at startup and retrieves `UserProfile` (`nickname`, `gender_id`, `avatar`, `unique_id`) | `src-tauri/src/api/auth.rs`, `src/stores/authStore.ts` | Startup auto-restore & expired-token logout test |

---

## 3. Home, Wordbooks & Learning Plans

| Original Class / Method | Evidence File / DEX | Key Observed Behavior | BetterBCZ Implementation Module | Test Basis |
|---|---|---|---|---|
| `HomeActivity`, `HomeActivityKt`, `PlayerModel`, `HomeDisplayMode.NEBULA`, `WordPlanFragment`, `WordPlanInfoView`, `WinningStreakBarView` | `features/home/*.smali` | Displays active book progress, today's new/review targets, word-cloud nebula, win streak (`win_streak_status`), and study/review/spell launch entries | `src/pages/HomePage.tsx`, `src/components/WordCloudCanvas.tsx`, `src-tauri/src/api/study.rs` | Live read-only verification of `get_study_home_v2` / `home_v2` / `win_streak_status` |
| `AllBooksSelectActivity`, `BookShelfHostActivity`, `BookCategory`, `SwitchScheduleFragment`, `AdjustScheduleClassicFragment` | `features/books-progress/*.smali` | Fetches catalog (`get_all_books_basic_info_v3`/`v4`), user plans (`get_all_selected_book_plan_info`, `get_user_plans_bundle`), book description, paid books; updates book/daily plan via `select_book` / `select_game_book` / `set_active_plans` | `src/pages/WordbooksPage.tsx`, `src-tauri/src/api/books.rs` | Unit tests for remaining-days calculation; live read of catalog & bookshelf |

---

## 4. Core Learning Session, Quiz Engine, Review & Sync

| Original Class / Method | Evidence File / DEX | Key Observed Behavior | BetterBCZ Implementation Module | Test Basis |
|---|---|---|---|---|
| `SchedulePrepareObservables`, `LearnRecordManager` (`Z`, `d0`, `W`, `V`, `m`), `TopicLearnRecord`, `UserLearnedWordInfo` | `features/books-progress/*.smali` | Classic progress model: roadmap (`roadmap_by_word_level_v2`) + learned records (`get_learned_words_list`), `score` (`-1` killed, `-1024` untouched, `<3` today-new pending, `<4` review pending), `span_days==0 -> isTodayNew`, `update_days -> topicDay`, batch upload via `update_done_data` | `src-tauri/src/api/study.rs`, `src/core/study/classicScheduler.ts` | Unit tests for merge, score-floor repair, kill/unkill, and pending queues |
| `GameApiService` (`home_v2`, `get_roadmap`, `get_study_record`, `start_round`, `submit_study_record`, `finish_round`, `discard_round`, `sync_combo`) & `StudyRecordItem` | `bcz.apk` `classes13.dex`, `classes.dex` (`i4`, `u4`, `ed/c2`) | Round-based progress model (`game_mode != 0`): versioned `StudyRecordItem` (`topic_id`, `stage`, `is_killed`, `half_time`, `next_review_time`, `learn_time`, `last_modify_time`, `correct_times`, `attempt_times`, `usage_time`, `review_count`) synced per round via `start_round` -> `finish_round` | `src-tauri/src/api/game.rs`, `src/core/study/roundSessionEngine.ts` | Unit tests for round lifecycle, version tracking, and idempotent submission checks |
| `StudySessionViewModel`, `StudySessionStage`, `StudyAnswerAdvanceCoordinator`, `QuestionType` (113 IDs), `AndroidStrategyQuestionType`, `StudyQuestionTypeResolverKt`, `StudyHintMapperKt` | `features/study/*.smali` | 5 stages (`Preparing`, `Selection`, `Quiz`, `Wiki`, `Settlement`); 6 memory modes (`Deep`, `Context`, `Picture`, `Rhyme`, `Professional`, `Cake`); wrong option stays disabled while retrying; clean first-try correct advances combo & triggers FX; advance waits on audio (1000ms cap) + feedback + combo burst (250ms) | `src/core/study/sessionMachine.ts`, `src/pages/StudySessionPage.tsx` | State machine unit tests covering all stages, wrong-retry -> Wiki flow, kill flow, and hints |
| `StudyDefaultAudioPolicyKt`, `StudyQuestionAudioPolicyKt`, `MinorStudyPronunciationPolicy` | `features/study/model/*AudioPolicy*.smali` | Entry auto-play once per `presentationSeq`, post-correct word audio on `DMCH2WORD`/word settle, US/UK accent routing with fallback, manual replay cancels previous playback | `src/core/audio/studyAudioController.ts` | Unit tests for accent selection and entry/post-answer playback rules |
| `ComboTier`, `QuizTextOptionKt`, `QuizImageOptionGridKt`, `QuizProgressEffectsKt` | `features/quiz-ui/*.smali` | Combo tiers: `5..9`, `10..29`, `30..49`, `50..99`, `100+` (display cap `999`); wrong answer breaks streak unless protected | `src/core/study/combo.ts`, `src/components/quiz/*` | Unit tests for tier boundaries and reset behavior |
| `CardSpellStateHandler`, `CardSpellInputProcessor`, `CardSpellFillBlankProcessor`, `SpellUtilsKt`, `CakeSpellingFlowUiStateKt` | `features/study/model/spell/*.smali` | Normalized case-insensitive spell evaluation, fill-blank masking, card hint progression (`Hidden -> Chunks -> Word`), Cake copy/partial/full dictation | `src/core/study/spellEngine.ts`, `src/components/quiz/SpellQuestion.tsx` | Unit tests for normalization, fill-blank, and Cake copy/partial input |

---

## 5. Word Details (In-Session Wiki)

| Original Class / Method | Evidence File / DEX | Key Observed Behavior | BetterBCZ Implementation Module | Test Basis |
|---|---|---|---|---|
| `WordWikiPresenter`, `ExtendedWordInfo`, `WikiExamFrequencyDelegate`, `WikiRealExamDelegate`, `WikiPhraseExamDelegate`, `WikiRootAffixDelegate` | `features/wiki/*.smali` | Progressive load of `TopicResourceV2` (`WordDictV2`: US/UK phonetic, `chn_means`, `en_means`, `sentences`, `short_phrases`, `synonyms`, `antonyms`, `variant_info`, `similar_words`), plus lazy supplements (`get_word_root`, `get_exam_freq_config`, `get_real_exam_stat`, `get_mean_exam_stat`, `get_mean_exam_page`) | `src/components/wiki/WordDetailPanel.tsx`, `src-tauri/src/api/resource.rs` | Unit tests for variant/example mapping; live read test of `get_topic_resource_v2` |
| `WikiMembershipDelegate`, `WikiMembershipState`, `WikiCardPointAccessCoordinatorKt` | `features/wiki/delegate/*.smali` | Strictly gates VIP tabs (`ROOT_AFFIX`, `EXAM_FREQ`, `SYNONYM_REPLACE`, `PHRASE`) via server `StrategyApiService` entitlement & free-quota check (`consume_card_point_free_count`); never locally bypassed | `src/core/wiki/entitlementGuard.ts`, `src-tauri/src/api/strategy.rs` | Unit tests verifying Free users cannot bypass gated tabs |

---

## 6. Training Modules, Media & Statistics

| Original Class / Method | Evidence File / DEX | Key Observed Behavior | BetterBCZ Implementation Module | Test Basis |
|---|---|---|---|---|
| `DefaultPreloadActivity`, `DefaultReviewActivity`, `WriteFragment`, `FastTestActivity`, `SelfTestActivity`, `WalkListenActivity`, `MatchReviewActivity`, `MatchTestLoader`, `AiQuizActivity` | `features/training/*.smali`, `bcz.apk` `classes12.dex`/`classes13.dex` | Native training modules: Self-Test (known/unknown), PlusReview drills (meaning-to-word, listening, spelling), Hard Review (`get_hardreview_words`), Walk Listen, AI Quiz (`ai_quiz_*`), Phrase Match (`BSUsers` `/rpc/users` -> `get_word_friends_info`, `redo_word_friend`, `save_word_friend_done_record`), plus H5 games via authenticated WebView | `src/pages/TrainingPage.tsx`, `src-tauri/src/api/resource.rs`, `src-tauri/src/api/game.rs` | Unit tests for study/spelling/input logic; live read verification of training endpoints |
| `SpeedListeningViewModel`, `SpeedListeningSessionDelegate`, `PlayNode`, `FmService` | `features/web-media/speedlistening/*.smali`, `FmService.smali` | Speed Listening `PlayNode` sequence (`Word[1..N] -> Meaning -> Sentence -> SentenceTrans`), playback rate `0.5x..2.0x`, sleep timer, pause/resume taxonomy; Word Radio (`get_word_radio_topics`, batch 12) | `src/pages/training/SpeedListeningPage.tsx`, `src/pages/training/WordRadioPage.tsx` | Unit tests for `PlayNode` queue builder and sleep timer state |
| `get_calendar_daily_info`, `get_daka_base_info`, `win_streak_status`, `get_achievement`, `memory-curve` | `UserStudyApiService`, `bcz.apk` `classes14.dex` | Official calendar daily word lists, daka dates, total daka days, win streak, book progress, and official memory curve page | `src/pages/StatsPage.tsx`, `src-tauri/src/api/stats.rs` | Live read-only verification of calendar & daka APIs |

---

## 7. Together Study (`一起背`) & Authenticated WebView

| Original Class / Method | Evidence File / DEX | Key Observed Behavior | BetterBCZ Implementation Module | Test Basis |
|---|---|---|---|---|
| `TogetherLearningFragment`, `TogetherHallContainerFragment`, `BczWebFragment`, `SimpleWebView`, `CookieConfig`, `WhiteListMgr`, `BczWebHelperKt`, `BczWebFragment${SystemJSI,BaseInfo,BczPageJump,AudioPlayerJSI}` | `features/web-media/*.smali`, `bcz.apk` `classes.dex` & `classes12.dex` | Loads `https://group.baicizhan.com/study_together` (and official training H5 URLs) with `inbczapp=android`, UA `bcz_app_android/<ver> ...`, cookies scoped ONLY to `.baicizhan.com`/`.baicizhan.org`/`.bczeducation.cn`, JS bridges (`bcz_system`, `bcz_baseInfo`, `bcz_pageJump`, `bcz_audioPlayer`) exposed ONLY to whitelisted official domains; external URLs opened in system browser without tokens | `src-tauri/src/webview/mod.rs`, `src/pages/TogetherStudyPage.tsx`, Android/Windows WebView adapters | Domain-whitelist unit tests (ensuring external domains never receive cookies/JS bridge); real-device Android WebView & Windows WebView2 verification |
