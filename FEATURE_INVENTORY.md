# BetterBCZ — Original Feature Inventory (`FEATURE_INVENTORY.md`)

> **Reference Baseline**: Baicizhan Android `7.10.24` (`ChaunSh/baicizhan-mobile-original`, 349 curated Smali files) cross-verified against `bcz.apk` (`com.jiongji.andriod.card` `7.10.26`, versionCode `7102601`, 14 DEX files).  
> **Scope Classification**: `In Scope` · `Out of Scope` · `Needs Investigation`  
> **Verification Status**: `Static Evidence Only` · `Live Read Verified` · `Live Write Verified` · `Blocked`

---

## 1. Account & Authentication

| Feature | Module | Original Entry | Activity / Fragment | Key Classes & Methods | API / Protocol | Data Model | Scope | Verification |
|---|---|---|---|---|---|---|---|---|
| 手机号 + 短信验证码登录 | Account | Login Screen | `LoginActivity`, `AccountVerificationActivity` | `Lfm/y;.S/.U/.O`, `SmsCaptcha` (`LOGIN_OR_REG=5`) | Thrift `/rpc/unified_user_service`: `send_sms_verify_code`, `login_with_phone` | `PhoneLoginRequest`, `PhoneVerifyCodeRequest`, `UserLoginResult` | `In Scope` | `Static Evidence Only` |
| 会话校验与自动恢复 | Account | App Startup | `ThirdPartyWrapperActivity`, `HomeActivity` | `UnifiedUserService$Client.check_access_token`, `get_profile` | Thrift `/rpc/unified_user_service`: `check_access_token`, `get_profile`, `get_bind_info` | `AccessTokenCheckResult`, `UserProfile`, `UserBindInfo` | `In Scope` | `Static Evidence Only` |
| 账号退出与状态清理 | Account | Settings | Account settings | Local credential/cookie/WebView clear | Local only (clears `access_token`, WebView cookies, runtime cache) | Session store | `In Scope` | `Static Evidence Only` |
| 运营商一键登录 | Account | Login Screen | `LoginActivity` (`onekey.a`) | `PhoneFreeVerifyRequest` | Carrier SDK + `login_with_phone` | `PhoneFreeVerifyRequest` | `Out of Scope` | Carrier Android-only SDK; SMS login covers phone login cleanly |
| 第三方登录 (微信/QQ/华为/Apple/Google/Kakao) | Account | Login Screen | `LoginActivity` | `third_party_login`, `apple_login`, `google_login` | Proprietary mobile SDKs | `ThirdPartyLoginRequest` | `Out of Scope` | Prompt specifies phone + SMS login |
| 游客体验模式 (`have_a_try`) | Account | Login Screen | `LoginActivity` | `have_a_try_v2` | `UnifiedUserService` | `UserTryResult` | `Out of Scope` | Prompt forbids guest mode |
| 风控 / 图形验证码验证 | Account | Verification | `UnifiedUserService` / Official WebView | `get_img_captcha`, `verify_img_captcha`, `LogicException` | Thrift + Embedded Official WebView | `ImgCaptcha` | `In Scope` | `Needs Investigation` (trigger error codes to be confirmed on live server) |

---

## 2. Home & Learning Plan

| Feature | Module | Original Entry | Activity / Fragment | Key Classes & Methods | API / Protocol | Data Model | Scope | Verification |
|---|---|---|---|---|---|---|---|---|
| 首页学习状态与进度卡片 | Home | Main Tab 1 | `HomeActivity`, `HomeActivityKt`, `WordPlanFragment`, `WordPlanInfoView` | `PlayerModel`, `WordCardKt`, `StudyHomeV2` / `PlansHomeBundle` | Classic: `UserStudyApiService.get_study_home_v2`, `user_basic_info_v2`; Round-Mode: `GameApiService.home_v2`, `game_home`, `multi_book_sync_info` | `StudyHomeV2`, `StudyHomeProgress`, `StudyHomeToday`, `PlansHomeBundle`, `UserPlanInfo` | `In Scope` | `Static Evidence Only` |
| 首页词云 / 星云氛围展示 | Home | Main Tab 1 (`HomeDisplayMode.NEBULA`) | `HomeActivityKt` | `HomeDisplayMode`, `PlayerModel` | Derived from active book roadmap + learned records | `UserRoadMapElementV2`, `UserLearnedWordInfo` / `StudyRecordItem` | `In Scope` | `Static Evidence Only` |
| 连续学习 / 连胜条 | Home | Main Tab 1 | `WinningStreakBarView` | `WinningStreakBarView` | `UserStudyApiService.win_streak_status`, `submit_win_streak_records` | `WinStreakStatus` | `In Scope` | `Static Evidence Only` |
| 每日学习打卡 | Home / Settlement | Post-session / Home | `StudySessionViewModel` (`GoDaka`) | `user_daka_v2`, `get_daka_base_info` | `UserStudyApiService.user_daka_v2`, `get_daka_base_info` | `UserDakaRequest`, `UserDakaShareInfo`, `UserDakaBaseInfo` | `In Scope` | `Static Evidence Only` |
| 营销弹窗 / 商城 / 铜板兑换 / IP装扮 / 广告 | Home | Banners / Popups | `GoldenView`, `AdvertiseApiService`, `MallProxyService` | `get_copper_exchange_info`, `open_box`, `bcz-mall` | `AdvertiseApiService`, `MallProxyService` | Marketing payloads | `Out of Scope` | Prompt explicitly removes marketing/operational clutter |

---

## 3. Wordbooks & Schedule Management

| Feature | Module | Original Entry | Activity / Fragment | Key Classes & Methods | API / Protocol | Data Model | Scope | Verification |
|---|---|---|---|---|---|---|---|---|
| 词书分类与全部词书浏览 | Wordbooks | Bookshelf / Select Book | `AllBooksSelectActivity`, `BookShelfHostActivity` | `BookCategory`, `BookUpdateInfos` | `UserStudyApiService.get_all_books_basic_info_v3`, `get_all_books_basic_info_v4`, `get_book_description`, `get_payed_books` | `UserBookListInfo`, `UserBookListInfoV4`, `UserBookBasicInfo`, `UserBookCategory`, `BookLevelInfo` | `In Scope` | `Static Evidence Only` |
| 我的书架与多计划管理 | Wordbooks | Bookshelf | `BookShelfHostActivity`, `SwitchScheduleFragment` | `SwitchVm`, `MultiPlanBookSelectionStrategy` | `UserStudyApiService.get_all_selected_book_plan_info`, `get_user_plans_bundle`, `set_active_plans`; `GameApiService.get_plan_infos` | `SelectBookPlanInfo`, `UserPlansBundle`, `SetActivePlansRsp` | `In Scope` | `Static Evidence Only` |
| 选择词书 / 切换词书 / 调整每日学习量 | Wordbooks | Edit Schedule | `EditScheduleActivity`, `AdjustScheduleClassicFragment`, `SwitchScheduleFragment` | `AdjustClassicVm`, `BookRecord.computeDaysByWords` | Classic: `UserStudyApiService.select_book`, `reset_done_score_data`; Round-Mode: `GameApiService.select_game_book`, `switch_game_mode` | `UserSelectedBookInfo`, `UserPlanInfo` | `In Scope` | `Static Evidence Only` |
| 词表状态查看与斩/重学管理 | Wordbooks | Word List | `WordList2*` | `get_word_list_status`, `cut_word_list`, `cancel_cut_word_list`, `relearn_word_list` | `UserStudyApiService` | `WordListItem` | `In Scope` | `Static Evidence Only` |
| 自定义生词本 | Wordbooks | User Book | `UserBookService` | `get_user_books`, `get_user_book_words`, `add_words_to_book`, `delete_user_book_words` | Thrift `/rpc/user_book`: `UserBookService` | `UserBookInfo`, `UserBookItem` | `In Scope` | `Static Evidence Only` |

---

## 4. Core Vocabulary Learning & Review

| Feature | Module | Original Entry | Activity / Fragment | Key Classes & Methods | API / Protocol | Data Model | Scope | Verification |
|---|---|---|---|---|---|---|---|---|
| 路线表与学习记录拉取/合并 | Study | Session Prepare | `SchedulePrepareObservables` | `LearnRecordManager` (`Z()`, `d0()`, `W()`) | Classic: `roadmap_by_word_level_v2`, `get_learned_words_list`, `get_book_resource_update_info`; Round-Mode: `GameApiService.get_roadmap`, `get_study_record`, `sync_info` | `UserRoadMapElementV2`, `UserLearnedWordInfo`, `RoadmapInfo`, `StudyRecordItem` | `In Scope` | `Static Evidence Only` |
| 词条多媒体与 ZPK 资源按需加载 | Study | Session & Wiki | `ZpkConfig`, `ZpkGlideDataFetcher`, `Lqf/e` | `ZPAK` binary reader (`0x4b41505a`, header 128B, entry 48B, zlib) | `ResourceService.get_topic_resource_v2`, `get_topic_resource_v3`, `get_zpk_infos`, `get_media_by_topic_ids` + CDN (`7n.bczcdn.com`, `vol.bczcdn.com`, `word.bczcdn.com`) | `TopicResourceV2`, `ZpkInfo`, `WordDictV2`, `WordMedia` | `In Scope` | `Static Evidence Only` |
| 核心学习会话状态机与全部题型 | Study | Start Study / Review / Spell | `StudySessionActivity`, `StudySessionPageKt`, `StudySessionContentKt` | `StudySessionViewModel`, `StudyQuestionFaceDelegate`, `StudyAnswerAdvanceCoordinator`, `QuestionType` (113 IDs) | Classic: `update_done_data`; Round-Mode: `GameApiService.start_round`, `submit_study_record`, `finish_round`, `discard_round`, `sync_combo` | `StudySessionStage`, `RoundReq`/`RoundRsp`, `FinishRoundReq`/`FinishRoundRsp`, `StudyRecordItem` | `In Scope` | `Static Evidence Only` |
| 学习模式 (Deep / Picture / Context / Rhyme / Professional / Cake) | Study | Study Settings / Session | `PictureMode*`, `ContextMode*`, `DeepMode*`, `RhymeMode*`, `ProfessionalMode*`, `CakeMode*` | `StudyModeMappingKt`, `StudyQuestionTypeResolverKt`, `StudyHintMapperKt` | `get_user_study_config`, `get_user_study_mode`, `book_mode_list`, `set_study_*_mode` | `UserStudyConfig`, `AndroidStrategyQuestionType` | `In Scope` | `Static Evidence Only` |
| 拼写题型 (Full Spell / Card Spell / Cake Copy / Partial) | Study | Spelling / Study | `FullSpellQuestionContentKt`, `CardSpellQuestionContentKt`, `Cake*Spell*` | `CardSpellStateHandler`, `CardSpellInputProcessor`, `CardSpellFillBlankProcessor`, `SpellUtilsKt` | Same session submission RPCs | `SpellQuestionUiModel`, `CakeSpellingFlowUiState` | `In Scope` | `Static Evidence Only` |
| 答题反馈、连击档位 (5/10/30/50/100) 与斩词 | Study / Quiz UI | In Session | `QuizTextOptionKt`, `QuizImageOptionGridKt`, `QuizProgressEffectsKt` | `ComboTier`, `StudyComboFirstUnlockDelegate`, `RemoveWordRequest` | `sync_combo`, `cut_word_list` / `is_killed` | `ComboInfo`, `RemoveWordRequestPhase` | `In Scope` | `Static Evidence Only` |
| 官方音频自动播放、美/英音与例句朗读 | Study / Audio | In Session & Wiki | `StudyQuestionFaceDelegate` | `StudyDefaultAudioPolicyKt`, `StudyQuestionAudioPolicyKt`, `MinorStudyPronunciationPolicy` | Official CDN MP3/M4A + ZPK audio entries | `StudyQuestionAudioTarget`, `WordBasicInfo`, `SentenceInfo` | `In Scope` | `Static Evidence Only` |
| 复习调度 (Classic Score/Span & Round Half-Life) | Review | Review Mode | `LearnRecordManager`, `SchedulePrepareObservables`, `com.baicizhan.app.biz.game.*` | Classic `score`/`topicDay`/`reviewRound` + Game `half_time`/`next_review_time`/`stage` | Server-authoritative `start_round` / `get_word_list_status` / `get_learned_words_list` | `UserLearnedWordInfo`, `StudyRecordItem`, `WordListItem` | `In Scope` | `Needs Investigation` (exact client-side `half_time` update formula in `game` module if client computes before `finish_round`) |

---

## 5. Word Details (In-Session Wiki Only — Standalone Lookup Excluded)

| Feature | Module | Original Entry | Activity / Fragment | Key Classes & Methods | API / Protocol | Data Model | Scope | Verification |
|---|---|---|---|---|---|---|---|---|
| 背词中单词详情页 (音标/中英释义/例句/词形变化/短语/近反义词/形近词) | Wiki | After Answer / Wrong / Detail Button | `WordWikiPresenter`, `StudyWikiV2Fragment` | `WordHeaderSectionKt`, `ExtensionContentKt`, `WikiSimilarWordsKt`, `ExtendedWordInfo` | `ResourceService.get_topic_resource_v2` | `TopicResourceV2`, `WordDictV2`, `VariantInfo`, `SentenceInfo`, `ShortPhraseInfo`, `SynAntInfo` | `In Scope` | `Static Evidence Only` |
| 词根词缀、真题考频、考义统计、真题分页 (严格遵循 VIP / 免费额度限制) | Wiki | Wiki Tabs | `WikiExamFrequencyDelegate`, `WikiRealExamDelegate`, `WikiPhraseExamDelegate`, `WikiRootAffixDelegate`, `WikiMembershipDelegate` | `WikiCardPointAccessCoordinatorKt` | `ResourceService`: `get_word_root`, `get_exam_freq_config`, `get_real_exam_stat`, `get_mean_exam_stat`, `get_mean_exam_page`; `StrategyApiService`: `get_user_entitlement_infos`, `query_card_point_free_count`, `consume_card_point_free_count` | `WordRootRes`, `BookConfig`, `MeanExamStat`, `MeanExamPage`, `UserEntitlementInfos` | `In Scope` | `Static Evidence Only` |
| 独立查词入口 / 单词搜索页面 / 独立词典模块 | Lookup | Home Search Bar | `LookupWordActivity` | `search_word_v2`, `get_dict_by_word_v2`, `get_dict_wiki_by_word` | `ResourceService` | `SearchWordResultV2` | `Out of Scope` | Explicitly excluded by PART 7.4 |

---

## 6. Training Modules (All English Learning Training Preserved)

| Feature | Module | Original Entry | Activity / Fragment | Key Classes & Methods | API / Protocol | Data Model | Scope | Verification |
|---|---|---|---|---|---|---|---|---|
| 训练场入口与模块配置 | Training | Main Tab 3 | `training_ground` H5 / Native Hub | `get_train_page_resource` | `UserStudyApiService.get_train_page_resource` + `https://learn.baicizhan.com/training_ground/` | `TrainPageResources`, `TrainPageResource` | `In Scope` | `Static Evidence Only` |
| 专项训练 (听音选义/中文选词/拼写/完形/语块/朗读) | Training | Training Hub | `DefaultPreloadActivity`, `DefaultReviewActivity`, `WriteFragment`, `WordReadingFragment`, `MeanToWordFragment`, `PatternClozeFragment`, `PatternChunkFragment` | `DefaultPreloadActivity.q1(ctx, type)` (`type=3,4,5,21,22,23,24`) | `LearnRecordManager` (`update_done_data`) + ASR (`https://asr.baicizhan.com/` for `WordReadingFragment`) | `TopicRecord`, `TopicLearnRecord` | `In Scope` | `Needs Investigation` (`WordReadingFragment` requires mic + ASR token; prompt PART 13.2 forbids unnecessary mic permission unless user-initiated for speech training) |
| 速听 (Speed Listening) | Training / Media | Training Hub | `SpeedListeningViewModel` | `SpeedListeningSessionDelegate` (`PlayNode`: Word -> Meaning -> Sentence -> SentenceTrans), `SpeedListeningSettingsDelegate` | Roadmap + `TopicResourceV2` + `cut_word_list` / `add_collect_words` | `SpeedListeningUiState`, `PlayNode` | `In Scope` | `Static Evidence Only` |
| 随身听 (Walk Listen) | Training / Media | Training Hub (`type=7`) | `WalkListenActivity` | `WalkListenActivity` (1500ms interval, speed setting, sentence toggle) | Roadmap + `TopicResourceV2` | `TopicRecord` | `In Scope` | `Static Evidence Only` |
| 单词电台 (Word Radio / FM) | Training / Media | Training Hub | `FmService`, `AudioCenterActivity` | `FmService` (batch 12), `get_word_radio_topics` | `ResourceService.get_word_radio_topics`, `get_media_by_topic_ids` | `WordRadioTopicReq`, `WordRadioTopicPage`, `WordMedia` | `In Scope` | `Static Evidence Only` |
| 单词自检 (Self-Test / Fast Test) | Training | Training Hub | `FastTestActivity`, `SelfTestActivity` | `FastTestModel`, `FastTestStrategy` | Roadmap + `LearnRecordManager` / `update_done_data` | `TopicRecord` | `In Scope` | `Static Evidence Only` |
| 短语配对 / 搭配训练 (Phrase Match) | Training | Training Hub (`type=6`) | `MatchReviewActivity`, `PhraseGroupActivity` | `MatchTestLoader`, `MatchTestlib` | `ResourceService.get_chain_learning_phrases` + `phrase_match_test` sync | `MatchTestlib` | `In Scope` | `Needs Investigation` (exact Thrift service for `MatchTestLoader` `LoadRequest`/`SyncRequest`) |
| 难词复习 (Hard Review) | Training | Training Hub | Hard Review | `get_hardreview_words`, `get_hardreview_data`, `finish_hardreview_round` | `ResourceService` + `GameApiService` | `HardReviewWordItem`, `HardReviewDataItem`, `FinishHardReviewRoundReq` | `In Scope` | `Static Evidence Only` |
| AI 抽背 (AI Voice Quiz) | Training | Training Hub | `AiQuizActivity`, `AiQuizViewModel`, `AiQuizScreenKt` | `ai_quiz_start_session`, `ai_quiz_submit_answer`, `ai_quiz_get_history`, `ai_quiz_get_accuracy_30d` | `GameApiService` + ASR (`https://ai-hub.baicizhan.com/asr/funasr/transcriptions`) | `AiQuizSessionInfo`, `AiQuizSubmitAnswerReq`/`Rsp`, `AiQuizAccuracyRsp` | `In Scope` | `Needs Investigation` (voice mode vs text-meaning fallback; `AiQuizSubmitAnswerReq` accepts `meaning` / `recognized_text` or `audio`) |
| 远程 H5 训练游戏 (抢词 / 单词对战 / 消消练 / 一站到底 / 4x4) | Training | Training Hub | `BczWebDirector` -> `BczWebFragment` | `PkApiService.get_pk_address` + official H5 URLs (`learn.baicizhan.com/4x4/`, `pk.baicizhan.com/pages/challenge/`, `reading.baicizhan.com/h5/fe-incentive-system/index/snatch-word/`, `word-elimination-practice/`) | Authenticated WebView (Cookies + UA + JS Bridge on trusted `*.baicizhan.com` domains) | H5 Web App | `In Scope` | `Static Evidence Only` |

---

## 7. Statistics & Study History

| Feature | Module | Original Entry | Activity / Fragment | Key Classes & Methods | API / Protocol | Data Model | Scope | Verification |
|---|---|---|---|---|---|---|---|---|
| 每日学习日历与历史单词明细 | Statistics | Calendar / Stats | Calendar UI | `get_calendar_daily_info(date, page_offset, page_size)` | `UserStudyApiService` | `CalendarDailyInfo`, `CalendarDailyWord` | `In Scope` | `Static Evidence Only` |
| 累计打卡天数与打卡日期记录 | Statistics | Calendar / Stats | Daka UI | `get_daka_base_info(begin_date, end_date)` | `UserStudyApiService` | `UserDakaBaseInfo`, `UserDakaDate` | `In Scope` | `Static Evidence Only` |
| 连续学习天数与连胜状态 | Statistics | Home / Stats | `WinningStreakBarView` | `win_streak_status(client_date)` | `UserStudyApiService` | `WinStreakStatus` | `In Scope` | `Static Evidence Only` |
| 词书学习进度 / 掌握率 / 累计词汇 / 正确率 / 耗时 | Statistics | Stats / Home | `StudyHomeV2`, `PlansHomeBundle`, `get_learned_words_list`, `get_study_record`, `get_achievement` | Aggregated directly from official server records (`done_times`, `wrong_times`, `used_time`, `mastered`, `learned_words_count`, `ai_quiz_get_accuracy_30d`) | `UserStudyApiService` + `GameApiService` | `StudyHomeProgress`, `UserLearnedWordInfo`, `StudyRecordItem`, `UserAchievement` | `In Scope` | `Static Evidence Only` |
| 官方记忆曲线网页 | Statistics | Stats / Review | WebView | `https://learn.baicizhan.com/memory-curve/?bookId=<id>` | Authenticated official WebView | H5 Web App | `In Scope` | `Static Evidence Only` |

---

## 8. Together Study (`一起背`)

| Feature | Module | Original Entry | Activity / Fragment | Key Classes & Methods | API / Protocol | Data Model | Scope | Verification |
|---|---|---|---|---|---|---|---|---|
| 一起背 (官方网页嵌入) | Together Study | Main / Together Tab | `TogetherLearningFragment`, `TogetherHallContainerFragment`, `BczWebFragment`, `SimpleWebView` | Entry URL: `https://group.baicizhan.com/study_together`; Cookies (`access_token`, device cookies); UA (`bcz_app_android/...`); JS Bridges (`bcz_system`, `bcz_baseInfo`, `bcz_pageJump`, `bcz_audioPlayer`) restricted to trusted official domains | Android System WebView / Windows WebView2 + trusted-domain Cookie & JS Bridge | Official H5 App | `In Scope` | `Needs Investigation` (exact JS Bridge methods on `SystemJSI`/`BaseInfo`/`BczPageJump` & `CookieConfig` domain list currently extracting from `bcz.apk`) |

---

## 9. BetterBCZ Platform & Client-Native Features

| Feature | Platform | Scope | Notes |
|---|---|---|---|
| Material 3 Expressive UI + Dynamic Color (Android) + 6 Accent Presets (Windows) | Android + Windows | `In Scope` | Light/Dark/System, 5-tab navigation (Home, Wordbooks, Training, Stats, Settings) |
| Responsive Layouts (Phone, Tablet Split-Pane, Desktop Sidebar, Immersive Study) | Android + Windows | `In Scope` | No stretched phone UI on tablet/desktop |
| Unified Input Mapping Layer (Keyboard / Mouse / Future Gamepad) | Windows (shared abstraction) | `In Scope` | Semantic actions, custom shortcuts, conflict detection, reset defaults |
| Android Daily Study Reminder (AlarmManager Exact Alarm + Boot Receiver + Cancel on Completion) | Android only | `In Scope` | Default OFF; on-demand permissions; graceful fallback without exact alarm; zero Windows reminders/tray |
| GitHub Release Checker & Manual Downloader (Public anonymous + Private GitHub App Device Flow) | Android + Windows | `In Scope` | Manual refresh only; no PAT; no hardcoded Client Secret; SHA-256 verification when digest provided |
| Local Redacted Diagnostic Logs & Export | Android + Windows | `In Scope` | Zero telemetry/analytics/crash-upload SDKs; strict token/cookie/SMS redaction |
