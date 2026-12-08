/**
 * Strongly-typed Tauri 2 IPC service layer mirroring `src-tauri/src/commands.rs`.
 * Zero mock fallbacks — every method invokes real Rust backend commands connected to
 * official Baicizhan servers or official GitHub REST APIs.
 */

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { ThemeMode, WindowsAccentId } from "../theme/tokens";

export interface SessionInfoDto {
  loggedIn: boolean;
  uniqueId: number | null;
  phoneMasked: string | null;
  gameMode: number;
  platform: string;
}

export interface UserProfile {
  nickname: string;
  genderId: number;
  avatar: string;
  uniqueId: number;
}

export interface AccessTokenCheckResult {
  accessToken: string;
  lastDevice: string;
  isNewUser: number;
}

export interface UserBookBasicInfo {
  id: number;
  name: string;
  totalWordsCount: number;
  isWordCourse: boolean;
  groupCount: number;
  bookFlag: number;
  img: string;
  desc: string;
  skuId: number;
  video: string;
}

export interface UserSubCategory {
  subName: string;
  bookIds: number[];
}

export interface UserBookCategory {
  categoryName: string;
  subCategories: UserSubCategory[];
  tagName: string;
  cateId: string;
}

export interface UserBookListInfo {
  booksInfo: UserBookBasicInfo[];
  categoriesInfo: UserBookCategory[];
}

export interface SelectBookPlanInfo {
  bookId: number;
  learnedWordsCount: number;
  groupId: number;
  dailyPlanCount: number;
  reviewPlanCount: number;
  mastered: number;
  bookGroup: number;
  countPerRound: number;
}

export interface UserPlansBundle {
  activeBookIds: number[];
  activeUpdatedAt: number;
}

export interface WordListItem {
  topicId: number;
  mastered: number;
  modifyTime: number;
  cut: boolean;
  nextReviewDay: number;
  status: number;
}

export interface StudyHomeV2 {
  bookStatus: number;
  progress: { mastered: number; learned: number; total: number };
  today: {
    learned: number;
    learningPlan: number;
    reviewed: number;
    reviewPlan: number;
    finished: boolean;
    bookFinished: boolean;
    learningFinishedToday: boolean;
    learningFinished: boolean;
  };
}

export interface UserRoadMapElementV2 {
  topicId: number;
  wordLevelId: number;
  tagId: number;
  options: number[];
}

export interface UserLearnedWordInfo {
  topicId: number;
  score: number;
  usedTime: number;
  wrongTimes: number;
  doneTimes: number;
  spanDays: number;
  updateDays: number;
  createdAt: number;
  spellScore: number;
  listeningScore: number;
  chnScore: number;
  reviewRound: number;
}

export interface UserDoneWordRecord {
  wordTopicId: number;
  currentScore: number;
  spanDays: number;
  usedTime: number;
  doneTimes: number;
  wrongTimes: number;
  isFirstDoAtToday: number;
  tagId: number;
  spellScore: number;
  listeningScore: number;
  chnScore: number;
  reviewRound: number;
}

export interface WinStreakStatus {
  enable: number;
  winStreakDays: number;
  latestWinStreakDate: number;
  enableExperienceRanking: number;
  taskStatus: number;
}

export interface UserDakaDate {
  year: number;
  month: number;
  day: number;
  timestamp: number;
}

export interface UserDakaBaseInfo {
  totalDakaDays: number;
  dakaDates: UserDakaDate[];
}

export interface CalendarDailyWord {
  topicId: number;
  word: string;
  mean: string;
  accent: string;
  audioUri: string;
  wordLevelId: number;
}

export interface CalendarDailyInfo {
  state: number;
  hint: string;
  dailyWordCount: number;
  words: CalendarDailyWord[];
  resignState: number;
  resignMessage: string;
}

export interface UserDakaShareInfo {
  totalDakaDays: number;
  totalWords: number;
  dakaDates: UserDakaDate[];
}

export interface StudyRecordItem {
  topicId: number;
  stage: number;
  isKilled: boolean;
  halfTime: number;
  nextReviewTime: number;
  learnTime: number;
  lastModifyTime: number;
  correctTimes: number;
  attemptTimes: number;
  usageTime: number;
  reviewCount: number;
}

export interface StudyRecordResponse {
  studyRecords: StudyRecordItem[];
  version: number;
}

export interface RoundWordItem {
  topicId: number;
  halfDay: number;
  halfDayUpdated: number;
}

export interface RoundResponse {
  roundInfo: {
    roundId: string;
    roundCate: number;
    lifeCount: number;
    words: RoundWordItem[];
    roundType: number;
    roundTime: number;
  };
  planVersion: number;
  roundContinue: number;
}

export interface FinishRoundRequest {
  roundId: string;
  localVersion: number;
  words: StudyRecordItem[];
  studyScore: number;
  combo: number;
  correctRate: number;
  lifeCount: number;
  cakeSpellChallenge: boolean;
}

export interface AiQuizAccuracyRsp {
  accuracy30d: number;
  answeredCount: number;
  correctCount: number;
}

export interface AiQuizSessionInfo {
  sessionId: number;
  words: Array<{ id: number; topicId: number; sourceType: number }>;
}

export interface AiQuizSubmitAnswerRsp {
  status: number;
  copper: number;
  recognizedText: string;
  judgeReason: string;
}

export interface GameBookInfo {
  bookId: number;
  bookName: string;
  totalCount: number;
  learned: number;
  mastered: number;
  cover: string;
  status: number;
  remainDay: number;
}

export interface GameTodayLearnInfo {
  learned: number;
  reviewed: number;
  groupPlan: number;
  finishGroup: number;
}

export interface GameStudyHomeInfo {
  book: GameBookInfo;
  learnInfo: GameTodayLearnInfo;
}

export interface GamePlanEntry {
  bookId: number;
  bookName: string;
  countPerRound: number;
  targetRound: number;
  finishRound: number;
}

export interface GamePlansHomeBundle {
  activeBookIds: number[];
  plans: GamePlanEntry[];
}

export interface WordBasicInfo {
  topicId: number;
  word: string;
  accentUsa: string;
  accentUk: string;
  accentUsaAudioUri: string;
  accentUkAudioUri: string;
  deformationImgUri: string;
  etyma: string;
}

export interface MeanInfo {
  id: number;
  topicId: number;
  meanType: string;
  mean: string;
}

export interface SentenceInfo {
  id: number;
  topicId: number;
  chnMeanId: number;
  sentence: string;
  sentenceTrans: string;
  highlightPhrase: string;
  imgUri: string;
  audioUri: string;
}

export interface WordDictV2 {
  wordBasicInfo: WordBasicInfo | null;
  chnMeans: MeanInfo[];
  enMeans: MeanInfo[];
  sentences: SentenceInfo[];
}

export interface WordListWordMetaV2 {
  topicKey: TopicKey;
  word: string;
  meanCn: string;
  accentUsaAudioUri: string;
}

export interface TopicResourceV2 {
  zpkInfo: ZpkInfo | null;
  dict: WordDictV2 | null;
  media: WordMedia | null;
  rawV3Json: string | null;
}

export interface TopicKey {
  topicId: number;
  wordLevelId: number;
  tagId: number;
}

export interface ZpkInfo {
  topicKey: TopicKey;
  zpkUri: string;
  zpkMd5: string;
  zpkSize: number;
  zpkVersion: number;
}

export interface WordMedia {
  topicId: number;
  m4aAudioPath: string;
  amrAudioPath: string;
  tvPath: string;
  tvSnapshotPath: string;
  word: string;
  wordMeanCn: string;
  wordType: string;
  wordSentence: string;
  fmUpdatedAt: number;
  tvUpdatedAt: number;
  posterUpdatedAt: number;
  posterZpk: string;
}

export interface UnpackedZpkPayload {
  topicId: number;
  files: string[];
  metaJson: string | null;
  dataUris: Record<string, string>;
}

export interface WordRootRes {
  roots: Array<{ root: string; explain: string; words: string[] }>;
  wordPackCount: number;
}

export interface BookConfig {
  bookId: number;
  examFreq?: { examId: number; examName: string; freqPrefix: string } | null;
  regions: string[];
}

export interface HardReviewWordItem {
  topicId: number;
  score: number;
}

export interface WordRadioTopic {
  bookId: number;
  topicId: number;
  topic: string;
  bookName: string;
  wordAudio: string;
  meaningAudio: string;
  slowReadAudio: string;
  spellingAudio: string;
  rootAffixAudio: string;
  examFocusAudio: string;
  contextAudio: string;
  phraseAudio: string;
  recallAudio: string;
}

export interface WordRadioTopicPage {
  total: number;
  page: number;
  pageSize: number;
  items: WordRadioTopic[];
}

export interface UserEntitlement {
  entitlementKey: string;
  expireTime: number;
  maxValue: number;
  currentValue: number;
  nextRecoveryTime: number;
  nextRecoveryAmount: number;
  recoveryInterval: number;
  memberType: number;
}

export interface UserEntitlementInfos {
  memberInfo: UserEntitlement | null;
  wordEnergyInfo: UserEntitlement | null;
  sentenceEnergyInfo: UserEntitlement | null;
}

export interface CardPointFreeConsumeResult {
  success: boolean;
  sceneKey: string;
  totalCount: number;
  remainingCount: number;
  windowStartTime: number;
  refreshTime: number;
  failureReason: string;
}

export interface CardPointFreeQuotaResult {
  sceneKey: string;
  totalCount: number;
  remainingCount: number;
  windowStartTime: number;
  refreshTime: number;
}

export interface ReminderSettings {
  enabled: boolean;
  hour: number;
  minute: number;
  exactAlarmGranted: boolean;
  notificationGranted: boolean;
}

export interface ReminderPlatformStatus {
  supported: boolean;
  platform: string;
  settings: ReminderSettings;
  note: string;
}

export interface AppSettings {
  deviceId: string;
  themeMode: ThemeMode;
  windowsAccent: WindowsAccentId;
  androidDynamicColor: boolean;
  locale: string;
  shortcuts: Record<string, string>;
  gamepadShortcuts?: Record<string, string>;
  githubRepoUrl: string;
  githubClientId: string;
  reminder: ReminderSettings;
  voiceVolume: number;
  sfxVolume: number;
  confirmBeforeKill: boolean;
}

export interface XInputStatus {
  nativeSupported: boolean;
  connectedCount: number;
  connectedSlots: number[];
}

export interface LogEntry {
  timestamp: string;
  level: string;
  target: string;
  message: string;
}

export interface GithubAuthSummary {
  authenticated: boolean;
  hasRefreshToken: boolean;
  expiresAtUnix: number | null;
}

export interface DeviceFlowStart {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

export interface DeviceFlowPollStatus {
  status: string;
  message: string;
  expiresAtUnix: number | null;
}

export interface GithubReleaseAsset {
  id: number;
  name: string;
  size: number;
  contentType: string;
  browserDownloadUrl: string;
  apiUrl: string;
  sha256Digest: string | null;
  platformHint: "windows" | "android" | "other";
}

export interface GithubReleaseInfo {
  tagName: string;
  name: string;
  body: string;
  htmlUrl: string;
  publishedAt: string;
  prerelease: boolean;
  assets: GithubReleaseAsset[];
}

export interface ReleaseDownloadResult {
  savedPath: string;
  bytesWritten: number;
  computedSha256: string;
  expectedSha256: string | null;
  sha256Verified: boolean | null;
}

export interface ReleaseDownloadProgress {
  assetName: string;
  downloaded: number;
  total: number;
}

export interface OfficialWebViewLaunchResult {
  opened: boolean;
  mode: string;
  url: string;
  message: string;
}

export const tauriApi = {
  // Auth
  getSession: () => invoke<SessionInfoDto>("auth_get_session"),
  sendSms: (phone: string) => invoke<void>("auth_send_sms", { phone }),
  loginPhone: (phone: string, code: string) => invoke<SessionInfoDto>("auth_login_phone", { phone, code }),
  checkToken: () => invoke<AccessTokenCheckResult>("auth_check_token"),
  getProfile: () => invoke<UserProfile>("auth_get_profile"),
  logout: () => invoke<void>("auth_logout"),

  // Books & Plans
  getBooksCatalog: () => invoke<UserBookListInfo>("books_get_catalog"),
  getBookDescription: (bookId: number) => invoke<string>("books_get_description", { bookId }),
  getSelectedPlans: () => invoke<SelectBookPlanInfo[]>("books_get_selected_plans"),
  getPlansBundle: () => invoke<UserPlansBundle>("books_get_plans_bundle"),
  selectBook: (
    bookId: number,
    dailyPlanCount: number,
    reviewPlanCount: number,
    mode = 0,
    groupCount = 0
  ) =>
    invoke("books_select_book", {
      bookId,
      dailyPlanCount,
      reviewPlanCount,
      mode,
      groupCount,
    }),
  setActivePlans: (bookIds: number[]) => invoke<number[]>("books_set_active_plans", { bookIds }),
  getWordListStatus: (bookId: number) => invoke<WordListItem[]>("books_get_word_list_status", { bookId }),
  cutWords: (bookId: number, topicIds: number[]) => invoke<void>("books_cut_words", { bookId, topicIds }),
  cancelCutWords: (bookId: number, topicIds: number[]) =>
    invoke<void>("books_cancel_cut_words", { bookId, topicIds }),
  relearnWords: (bookId: number, topicIds: number[]) =>
    invoke<void>("books_relearn_words", { bookId, topicIds }),

  // Classic Study & Stats
  getStudyHomeV2: (bookId: number) => invoke<StudyHomeV2>("study_get_home_v2", { bookId }),
  getRoadmapV2: (bookId: number) => invoke<UserRoadMapElementV2[]>("study_get_roadmap_v2", { bookId }),
  getLearnedWords: (bookId: number) => invoke<UserLearnedWordInfo[]>("study_get_learned_words", { bookId }),
  updateDoneData: (
    lastSyncAt: number,
    records: UserDoneWordRecord[],
    currentWordLevelId: number,
    isTodayCompleted: boolean
  ) =>
    invoke<number>("study_update_done_data", {
      lastSyncAt,
      records,
      currentWordLevelId,
      isTodayCompleted,
    }),
  getWinStreak: (clientDate: number) => invoke<WinStreakStatus>("study_get_win_streak", { clientDate }),
  submitWinStreak: (clientDate: number, winStreakDates: number[]) =>
    invoke<WinStreakStatus>("study_submit_win_streak", { clientDate, winStreakDates }),
  getCalendarDaily: (dateYyyymmdd: number, pageOffset = 0, pageSize = 50) =>
    invoke<CalendarDailyInfo>("study_get_calendar_daily", { dateYyyymmdd, pageOffset, pageSize }),
  getDakaInfo: (begin: UserDakaDate, end: UserDakaDate) =>
    invoke<UserDakaBaseInfo>("study_get_daka_info", { begin, end }),
  submitDaka: (bookId: number, count: number, clientDate: UserDakaDate) =>
    invoke<UserDakaShareInfo>("study_submit_daka", { bookId, count, clientDate }),

  // Round-Based GameApi & AI Quiz
  gameGetHome: () => invoke<GameStudyHomeInfo>("game_get_home"),
  gameGetHomeV2: () => invoke<GamePlansHomeBundle>("game_get_home_v2"),
  gameSelectBook: (bookId: number, groupCount: number) =>
    invoke<GamePlanEntry>("game_select_book", { bookId, groupCount }),
  gameGetRoadmap: (bookId: number) => invoke<{ topicIds: number[]; version: number }>("game_get_roadmap", { bookId }),
  gameGetStudyRecord: (bookId: number) => invoke<StudyRecordResponse>("game_get_study_record", { bookId }),
  gameStartRound: (
    bookId: number,
    words: RoundWordItem[],
    studyRecordVersion: number,
    roundType = 1,
    roundCate = 1
  ) =>
    invoke<RoundResponse>("game_start_round", {
      bookId,
      words,
      studyRecordVersion,
      roundType,
      roundCate,
    }),
  gameFinishRound: (req: FinishRoundRequest) => invoke("game_finish_round", { req }),
  gameSubmitStudyRecord: (localVersion: number, bookId: number, words: StudyRecordItem[]) =>
    invoke<number>("game_submit_study_record", { localVersion, bookId, words }),
  aiQuizGetAccuracy: () => invoke<AiQuizAccuracyRsp>("ai_quiz_get_accuracy"),
  aiQuizStart: (bookId: number, topicCount = 10) =>
    invoke<AiQuizSessionInfo>("ai_quiz_start", { bookId, topicCount }),
  aiQuizSubmit: (itemId: number, meaning: string, finishSession: boolean) =>
    invoke<AiQuizSubmitAnswerRsp>("ai_quiz_submit", { itemId, meaning, finishSession }),

  // Resources, ZPK & Wiki Entitlements
  getTopicV3: (topicId: number) => invoke<string>("resource_get_topic_v3", { topicId }),
  getTopicV2: (key: TopicKey, channel = 1) =>
    invoke<TopicResourceV2>("resource_get_topic_v2", { key, channel }),
  getZpkInfos: (keys: TopicKey[]) => invoke<ZpkInfo[]>("resource_get_zpk_infos", { keys }),
  fetchZpk: (topicId: number, zpkUri: string) =>
    invoke<UnpackedZpkPayload>("resource_fetch_zpk", { topicId, zpkUri }),
  getWordMetaV2: (keys: TopicKey[]) =>
    invoke<WordListWordMetaV2[]>("resource_get_word_meta_v2", { keys }),
  getWordMetaV3: (bookId: number) =>
    invoke<WordListWordMetaV2[]>("resource_get_word_meta_v3", { bookId }),
  getMediaBatch: (topicIds: number[]) => invoke<WordMedia[]>("resource_get_media_batch", { topicIds }),
  getWordRoot: (topicId: number) => invoke<WordRootRes>("resource_get_word_root", { topicId }),
  getRealExamStat: (bookId: number, topicId: number) =>
    invoke<BookConfig>("resource_get_real_exam_stat", { bookId, topicId }),
  getHardReviewWords: (bookId: number, limit = 20) =>
    invoke<HardReviewWordItem[]>("resource_get_hardreview_words", { bookId, limit }),
  getWordRadio: (bookId: number, pageSize = 20, page = 1) =>
    invoke<WordRadioTopicPage>("resource_get_word_radio", { bookId, pageSize, page }),
  getEntitlements: () => invoke<UserEntitlementInfos>("strategy_get_entitlements"),
  queryFreeQuota: (sceneKeys: string[]) =>
    invoke<CardPointFreeQuotaResult[]>("strategy_query_free_quota", { sceneKeys }),
  consumeFreeQuota: (sceneKey: string) =>
    invoke<CardPointFreeConsumeResult>("strategy_consume_free_quota", { sceneKey }),

  // Official Trusted WebView
  openTogetherStudy: () => invoke<OfficialWebViewLaunchResult>("webview_open_together_study"),
  openOfficialUrl: (url: string, title: string, label: string) =>
    invoke<OfficialWebViewLaunchResult>("webview_open_official_url", { url, title, label }),

  // Settings, Reminder, Logs
  getSettings: () => invoke<AppSettings>("settings_get"),
  saveSettings: (settings: AppSettings) => invoke<AppSettings>("settings_save", { settings }),
  getReminderStatus: () => invoke<ReminderPlatformStatus>("reminder_get_status"),
  updateReminder: (reminderSettings: ReminderSettings) =>
    invoke<ReminderPlatformStatus>("reminder_update", { reminderSettings }),
  getLogs: () => invoke<LogEntry[]>("logs_get_entries"),
  exportLogsText: () => invoke<string>("logs_export_text"),

  // GitHub Release Manual Module
  githubGetAuthStatus: () => invoke<GithubAuthSummary>("github_get_auth_status"),
  githubStartDeviceFlow: (clientId: string) => invoke<DeviceFlowStart>("github_start_device_flow", { clientId }),
  githubPollDeviceFlow: (clientId: string, deviceCode: string) =>
    invoke<DeviceFlowPollStatus>("github_poll_device_flow", { clientId, deviceCode }),
  githubRevokeAuth: () => invoke<void>("github_revoke_auth"),
  githubFetchReleases: (repoUrl: string, clientId: string) =>
    invoke<GithubReleaseInfo[]>("github_fetch_releases", { repoUrl, clientId }),
  githubDownloadAsset: (asset: GithubReleaseAsset, clientId: string) =>
    invoke<ReleaseDownloadResult>("github_download_asset", { asset, clientId }),
  onGithubDownloadProgress: (cb: (p: ReleaseDownloadProgress) => void): Promise<UnlistenFn> =>
    listen<ReleaseDownloadProgress>("github-download-progress", (e) => cb(e.payload)),
  getXInputStatus: () => invoke<XInputStatus>("gamepad_get_xinput_status"),
  openPathOrUrl: (target: string) => invoke<void>("system_open_path_or_url", { target }),
};
