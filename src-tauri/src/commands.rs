//! Complete Tauri 2 IPC command bridge exposing real Baicizhan Thrift RPCs, ZPK unpacker,
//! trusted official WebView launcher, GitHub Release checker/downloader, settings, and diagnostic logs.

use crate::api::{auth, books, game, resource, study};
use crate::github::{
    self, DeviceFlowPollStatus, DeviceFlowStart, GithubAuthSummary, GithubReleaseAsset,
    GithubReleaseInfo, ReleaseDownloadResult,
};
use crate::logging::{DiagnosticLogger, LogEntry};
use crate::reminder::{self, ReminderPlatformStatus};
use crate::storage::{
    clear_bcz_session, clear_runtime_cache, load_bcz_session, load_settings, save_bcz_session,
    save_settings, AppSettings, ReminderSettings, StoredBczSession,
};
use crate::thrift::cookies::ClientContext;
use crate::thrift::http::{RpcError, ThriftHttpClient};
use crate::webview::{
    self, OfficialWebViewLaunchRequest, OfficialWebViewLaunchResult, TOGETHER_STUDY_URL,
};
use crate::xinput;
use serde::Serialize;
use std::sync::RwLock;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_opener::OpenerExt;

pub struct AppState {
    pub thrift: ThriftHttpClient,
    pub logger: DiagnosticLogger,
    pub settings: RwLock<AppSettings>,
    pub session: RwLock<Option<StoredBczSession>>,
}

impl AppState {
    pub fn initialize() -> Result<Self, String> {
        let logger = DiagnosticLogger::new();
        let thrift = ThriftHttpClient::new(logger.clone()).map_err(|e| e.to_string())?;
        let settings = load_settings();
        let session = load_bcz_session().unwrap_or(None);
        logger.info("app", "BetterBCZ core initialized");
        Ok(Self {
            thrift,
            logger,
            settings: RwLock::new(settings),
            session: RwLock::new(session),
        })
    }

    fn client_ctx(&self) -> ClientContext {
        let device_id = self
            .session
            .read()
            .ok()
            .and_then(|s| s.as_ref().map(|x| x.device_id.clone()))
            .or_else(|| self.settings.read().ok().map(|s| s.device_id.clone()))
            .unwrap_or_else(|| "betterbcz_device".to_string());
        ClientContext::new(device_id)
    }

    fn require_session(&self) -> Result<StoredBczSession, String> {
        self.session
            .read()
            .map_err(|_| "session lock poisoned".to_string())?
            .clone()
            .ok_or_else(|| "尚未登录百词斩账号".to_string())
    }
}

fn map_rpc_err(e: RpcError) -> String {
    match e {
        RpcError::Logic { code, message, .. } => format!("[{code}] {message}"),
        RpcError::System { code, message, .. } => format!("服务端错误 [{code}] {message}"),
        other => other.to_string(),
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfoDto {
    pub logged_in: bool,
    pub unique_id: Option<i64>,
    pub phone_masked: Option<String>,
    pub game_mode: i32,
    pub platform: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseDownloadProgress {
    pub asset_name: String,
    pub downloaded: u64,
    pub total: u64,
}

fn mask_phone(phone: &str) -> String {
    if phone.len() == 11 {
        format!("{}****{}", &phone[..3], &phone[7..])
    } else {
        phone.to_string()
    }
}

// ---------- Auth Commands ----------

#[tauri::command]
pub async fn auth_get_session(state: State<'_, AppState>) -> Result<SessionInfoDto, String> {
    let sess = state
        .session
        .read()
        .map_err(|_| "session lock poisoned".to_string())?
        .clone();
    let platform = if cfg!(target_os = "android") {
        "android"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else {
        std::env::consts::OS
    }
    .to_string();

    Ok(match sess {
        Some(s) => SessionInfoDto {
            logged_in: !s.access_token.is_empty(),
            unique_id: Some(s.unique_id),
            phone_masked: Some(mask_phone(&s.phone)),
            game_mode: s.game_mode,
            platform,
        },
        None => SessionInfoDto {
            logged_in: false,
            unique_id: None,
            phone_masked: None,
            game_mode: 0,
            platform,
        },
    })
}

#[tauri::command]
pub async fn auth_send_sms(state: State<'_, AppState>, phone: String) -> Result<(), String> {
    let trimmed = phone.trim();
    if trimmed.len() < 7 {
        return Err("请输入有效的手机号".to_string());
    }
    let ctx = state.client_ctx();
    auth::send_sms_verify_code(&state.thrift, &ctx, trimmed, auth::SMS_VERIFY_LOGIN_OR_REG)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn auth_login_phone(
    state: State<'_, AppState>,
    phone: String,
    code: String,
) -> Result<SessionInfoDto, String> {
    let ctx = state.client_ctx();
    let res = auth::login_with_phone(&state.thrift, &ctx, phone.trim(), code.trim())
        .await
        .map_err(map_rpc_err)?;

    let stored = StoredBczSession {
        access_token: res.access_token.clone(),
        unique_id: res.unique_id,
        phone: if res.phone.is_empty() {
            phone.trim().to_string()
        } else {
            res.phone.clone()
        },
        game_mode: res.game_mode,
        device_id: ctx.device_id,
    };
    save_bcz_session(&stored).map_err(|e| format!("保存登录态失败: {e}"))?;
    if let Ok(mut guard) = state.session.write() {
        *guard = Some(stored.clone());
    }
    state.logger.info("auth", "Phone login succeeded");

    auth_get_session(state).await
}

#[tauri::command]
pub async fn auth_check_token(
    state: State<'_, AppState>,
) -> Result<auth::AccessTokenCheckResult, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    let res = auth::check_access_token(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)?;
    if !res.access_token.is_empty() && res.access_token != sess.access_token {
        let mut updated = sess;
        updated.access_token = res.access_token.clone();
        let _ = save_bcz_session(&updated);
        if let Ok(mut guard) = state.session.write() {
            *guard = Some(updated);
        }
    }
    Ok(res)
}

#[tauri::command]
pub async fn auth_get_profile(state: State<'_, AppState>) -> Result<auth::UserProfile, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    auth::get_profile(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn auth_logout(state: State<'_, AppState>) -> Result<(), String> {
    clear_bcz_session().map_err(|e| e.to_string())?;
    clear_runtime_cache();
    if let Ok(mut guard) = state.session.write() {
        *guard = None;
    }
    state.logger.info("auth", "User logged out; credentials & cache cleared");
    Ok(())
}

// ---------- Wordbooks & Plans Commands ----------

#[tauri::command]
pub async fn books_get_catalog(
    state: State<'_, AppState>,
) -> Result<books::UserBookListInfo, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    books::get_all_books_basic_info_v3(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn books_get_description(
    state: State<'_, AppState>,
    book_id: i32,
) -> Result<String, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    books::get_book_description(&state.thrift, &ctx, &sess.access_token, book_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn books_get_selected_plans(
    state: State<'_, AppState>,
) -> Result<Vec<books::SelectBookPlanInfo>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    books::get_all_selected_book_plan_info(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn books_get_plans_bundle(
    state: State<'_, AppState>,
) -> Result<books::UserPlansBundle, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    books::get_user_plans_bundle(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn books_select_book(
    state: State<'_, AppState>,
    book_id: i32,
    daily_plan_count: i32,
    review_plan_count: i32,
    mode: i32,
    group_count: i32,
) -> Result<books::UserSelectedBookInfo, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    books::select_book(
        &state.thrift,
        &ctx,
        &sess.access_token,
        book_id,
        daily_plan_count,
        review_plan_count,
        mode,
        group_count,
    )
    .await
    .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn books_set_active_plans(
    state: State<'_, AppState>,
    book_ids: Vec<i32>,
) -> Result<Vec<i32>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    books::set_active_plans(&state.thrift, &ctx, &sess.access_token, &book_ids)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn books_get_word_list_status(
    state: State<'_, AppState>,
    book_id: i32,
) -> Result<Vec<books::WordListItem>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    books::get_word_list_status(&state.thrift, &ctx, &sess.access_token, book_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn books_cut_words(
    state: State<'_, AppState>,
    book_id: i32,
    topic_ids: Vec<i32>,
) -> Result<(), String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    books::cut_word_list(&state.thrift, &ctx, &sess.access_token, book_id, &topic_ids)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn books_cancel_cut_words(
    state: State<'_, AppState>,
    book_id: i32,
    topic_ids: Vec<i32>,
) -> Result<(), String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    books::cancel_cut_word_list(&state.thrift, &ctx, &sess.access_token, book_id, &topic_ids)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn books_relearn_words(
    state: State<'_, AppState>,
    book_id: i32,
    topic_ids: Vec<i32>,
) -> Result<(), String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    books::relearn_word_list(&state.thrift, &ctx, &sess.access_token, book_id, &topic_ids)
        .await
        .map_err(map_rpc_err)
}

// ---------- Classic Study, Stats & Calendar Commands ----------

#[tauri::command]
pub async fn study_get_home_v2(
    state: State<'_, AppState>,
    book_id: i32,
) -> Result<study::StudyHomeV2, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    study::get_study_home_v2(&state.thrift, &ctx, &sess.access_token, book_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn study_get_roadmap_v2(
    state: State<'_, AppState>,
    book_id: i32,
) -> Result<Vec<study::UserRoadMapElementV2>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    study::roadmap_by_word_level_v2(&state.thrift, &ctx, &sess.access_token, book_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn study_get_learned_words(
    state: State<'_, AppState>,
    book_id: i32,
) -> Result<Vec<study::UserLearnedWordInfo>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    study::get_learned_words_list(&state.thrift, &ctx, &sess.access_token, book_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn study_update_done_data(
    state: State<'_, AppState>,
    last_sync_at: i64,
    records: Vec<study::UserDoneWordRecord>,
    current_word_level_id: i32,
    is_today_completed: bool,
) -> Result<i32, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    let res = study::update_done_data(
        &state.thrift,
        &ctx,
        &sess.access_token,
        last_sync_at,
        &records,
        current_word_level_id,
        is_today_completed,
    )
    .await
    .map_err(map_rpc_err)?;
    if is_today_completed {
        reminder::cancel_today_reminder_if_completed();
    }
    Ok(res)
}

#[tauri::command]
pub async fn study_get_win_streak(
    state: State<'_, AppState>,
    client_date: i32,
) -> Result<study::WinStreakStatus, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    study::win_streak_status(&state.thrift, &ctx, &sess.access_token, client_date)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn study_submit_win_streak(
    state: State<'_, AppState>,
    client_date: i32,
    win_streak_dates: Vec<i32>,
) -> Result<study::WinStreakStatus, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    study::submit_win_streak_records(
        &state.thrift,
        &ctx,
        &sess.access_token,
        client_date,
        &win_streak_dates,
    )
    .await
    .map_err(map_rpc_err)?;
    state.logger.info(
        "study",
        &format!("Submitted win streak record for {client_date}; refreshing status"),
    );
    study::win_streak_status(&state.thrift, &ctx, &sess.access_token, client_date)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn study_get_calendar_daily(
    state: State<'_, AppState>,
    date_yyyymmdd: i32,
    page_offset: i32,
    page_size: i32,
) -> Result<study::CalendarDailyInfo, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    study::get_calendar_daily_info(
        &state.thrift,
        &ctx,
        &sess.access_token,
        date_yyyymmdd,
        page_offset,
        page_size,
    )
    .await
    .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn study_get_daka_info(
    state: State<'_, AppState>,
    begin: study::UserDakaDate,
    end: study::UserDakaDate,
) -> Result<study::UserDakaBaseInfo, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    study::get_daka_base_info(&state.thrift, &ctx, &sess.access_token, &begin, &end)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn study_submit_daka(
    state: State<'_, AppState>,
    book_id: i32,
    count: i32,
    client_date: study::UserDakaDate,
) -> Result<study::UserDakaShareInfo, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    let res = study::user_daka_v2(
        &state.thrift,
        &ctx,
        &sess.access_token,
        book_id,
        count,
        &client_date,
        &ctx.time_zone,
    )
    .await
    .map_err(map_rpc_err)?;
    reminder::cancel_today_reminder_if_completed();
    Ok(res)
}

#[tauri::command]
pub async fn study_get_config(
    state: State<'_, AppState>,
) -> Result<study::UserStudyConfig, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    study::get_user_study_config(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)
}

// ---------- Round-Based GameApi & AI Quiz Commands ----------

#[tauri::command]
pub async fn game_get_home(state: State<'_, AppState>) -> Result<game::GameStudyHomeInfo, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::get_home(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn game_get_home_v2(
    state: State<'_, AppState>,
) -> Result<game::GamePlansHomeBundle, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::get_home_v2(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn game_select_book(
    state: State<'_, AppState>,
    book_id: i32,
    group_count: i32,
) -> Result<game::GamePlanEntry, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::select_game_book(&state.thrift, &ctx, &sess.access_token, book_id, group_count)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn game_get_roadmap(
    state: State<'_, AppState>,
    book_id: i32,
) -> Result<game::RoadmapInfo, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::get_roadmap(&state.thrift, &ctx, &sess.access_token, book_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn game_get_study_record(
    state: State<'_, AppState>,
    book_id: i32,
) -> Result<game::StudyRecordResponse, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::get_study_record(&state.thrift, &ctx, &sess.access_token, book_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn game_start_round(
    state: State<'_, AppState>,
    book_id: i32,
    words: Vec<game::RoundWordItem>,
    study_record_version: i64,
    round_type: i32,
    round_cate: i32,
) -> Result<game::RoundResponse, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::start_round(
        &state.thrift,
        &ctx,
        &sess.access_token,
        book_id,
        &words,
        study_record_version,
        round_type,
        round_cate,
    )
    .await
    .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn game_finish_round(
    state: State<'_, AppState>,
    req: game::FinishRoundRequest,
) -> Result<game::FinishRoundResponse, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::finish_round(&state.thrift, &ctx, &sess.access_token, &req)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn game_submit_study_record(
    state: State<'_, AppState>,
    local_version: i64,
    book_id: i32,
    words: Vec<game::StudyRecordItem>,
) -> Result<i64, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::submit_study_record(
        &state.thrift,
        &ctx,
        &sess.access_token,
        local_version,
        book_id,
        &words,
    )
    .await
    .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn ai_quiz_get_accuracy(
    state: State<'_, AppState>,
) -> Result<game::AiQuizAccuracyRsp, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::ai_quiz_get_accuracy_30d(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn ai_quiz_start(
    state: State<'_, AppState>,
    book_id: i32,
    topic_count: i32,
) -> Result<game::AiQuizSessionInfo, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::ai_quiz_start_session(&state.thrift, &ctx, &sess.access_token, book_id, topic_count)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn ai_quiz_submit(
    state: State<'_, AppState>,
    item_id: i64,
    meaning: String,
    finish_session: bool,
) -> Result<game::AiQuizSubmitAnswerRsp, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    game::ai_quiz_submit_answer(
        &state.thrift,
        &ctx,
        &sess.access_token,
        item_id,
        &meaning,
        finish_session,
    )
    .await
    .map_err(map_rpc_err)
}

// ---------- Resource, ZPK, Wiki & Entitlement Commands ----------

#[tauri::command]
pub async fn resource_get_topic_v3(
    state: State<'_, AppState>,
    topic_id: i32,
) -> Result<String, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_topic_resource_v3(&state.thrift, &ctx, &sess.access_token, topic_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_get_topic_v2(
    state: State<'_, AppState>,
    key: resource::TopicKey,
    channel: i32,
) -> Result<resource::TopicResourceV2, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_topic_resource_v2(&state.thrift, &ctx, &sess.access_token, &key, channel)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_get_zpk_infos(
    state: State<'_, AppState>,
    keys: Vec<resource::TopicKey>,
) -> Result<Vec<resource::ZpkInfo>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_zpk_infos(&state.thrift, &ctx, &sess.access_token, &keys)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_fetch_zpk(
    topic_id: i32,
    zpk_uri: String,
) -> Result<resource::UnpackedZpkPayload, String> {
    resource::fetch_and_unpack_zpk(topic_id, &zpk_uri).await
}

#[tauri::command]
pub async fn resource_get_word_meta_v2(
    state: State<'_, AppState>,
    keys: Vec<resource::TopicKey>,
) -> Result<Vec<resource::WordListWordMetaV2>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_word_list_word_meta_v2(&state.thrift, &ctx, &sess.access_token, &keys)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_get_word_meta_v3(
    state: State<'_, AppState>,
    book_id: i32,
) -> Result<Vec<resource::WordListWordMetaV2>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_word_list_word_meta_v3(&state.thrift, &ctx, &sess.access_token, book_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_get_media_batch(
    state: State<'_, AppState>,
    topic_ids: Vec<i32>,
) -> Result<Vec<resource::WordMedia>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_media_by_topic_ids(&state.thrift, &ctx, &sess.access_token, &topic_ids)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_get_word_root(
    state: State<'_, AppState>,
    topic_id: i32,
) -> Result<resource::WordRootRes, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_word_root(&state.thrift, &ctx, &sess.access_token, topic_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_get_exam_freq_config(
    state: State<'_, AppState>,
) -> Result<Vec<resource::ExamFreqConfig>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_exam_freq_config(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_get_real_exam_stat(
    state: State<'_, AppState>,
    book_id: i32,
    topic_id: i32,
) -> Result<resource::BookConfig, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_real_exam_stat(&state.thrift, &ctx, &sess.access_token, book_id, topic_id)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_get_mean_exam_page(
    state: State<'_, AppState>,
    chn_mean_id: i64,
    exam_id: i32,
    page: i32,
    page_size: i32,
    section: String,
    region: String,
) -> Result<resource::MeanExamPage, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_mean_exam_page(
        &state.thrift,
        &ctx,
        &sess.access_token,
        chn_mean_id,
        exam_id,
        page,
        page_size,
        &section,
        &region,
    )
    .await
    .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_get_hardreview_words(
    state: State<'_, AppState>,
    book_id: i32,
    limit: i32,
) -> Result<Vec<resource::HardReviewWordItem>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_hardreview_words(&state.thrift, &ctx, &sess.access_token, book_id, limit)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn resource_get_word_radio(
    state: State<'_, AppState>,
    book_id: i64,
    page_size: i32,
    page: i32,
) -> Result<resource::WordRadioTopicPage, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_word_radio_topics(
        &state.thrift,
        &ctx,
        &sess.access_token,
        book_id,
        page_size,
        page,
    )
    .await
    .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn strategy_get_entitlements(
    state: State<'_, AppState>,
) -> Result<resource::UserEntitlementInfos, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::get_user_entitlement_infos(&state.thrift, &ctx, &sess.access_token)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn strategy_query_free_quota(
    state: State<'_, AppState>,
    scene_keys: Vec<String>,
) -> Result<Vec<resource::CardPointFreeQuotaResult>, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::query_card_point_free_count(&state.thrift, &ctx, &sess.access_token, &scene_keys)
        .await
        .map_err(map_rpc_err)
}

#[tauri::command]
pub async fn strategy_consume_free_quota(
    state: State<'_, AppState>,
    scene_key: String,
) -> Result<resource::CardPointFreeConsumeResult, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    resource::consume_card_point_free_count(&state.thrift, &ctx, &sess.access_token, &scene_key)
        .await
        .map_err(map_rpc_err)
}

// ---------- Trusted Official WebView Commands ----------

#[tauri::command]
pub async fn webview_open_together_study(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<OfficialWebViewLaunchResult, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    let req = OfficialWebViewLaunchRequest {
        url: TOGETHER_STUDY_URL.to_string(),
        title: "一起背 · 百词斩官方页".to_string(),
        label: "together-study".to_string(),
    };
    webview::open_official_webview_window(&app, &req, &ctx, &sess.access_token, sess.unique_id)
}

#[tauri::command]
pub async fn webview_open_official_url(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    title: String,
    label: String,
) -> Result<OfficialWebViewLaunchResult, String> {
    let sess = state.require_session()?;
    let ctx = state.client_ctx();
    let req = OfficialWebViewLaunchRequest { url, title, label };
    webview::open_official_webview_window(&app, &req, &ctx, &sess.access_token, sess.unique_id)
}

// ---------- Settings, Reminder & Diagnostic Log Commands ----------

#[tauri::command]
pub async fn settings_get(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state
        .settings
        .read()
        .map(|g| g.clone())
        .map_err(|_| "settings lock poisoned".to_string())
}

#[tauri::command]
pub async fn settings_save(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    save_settings(&settings).map_err(|e| format!("保存设置失败: {e}"))?;
    if let Ok(mut guard) = state.settings.write() {
        *guard = settings.clone();
    }
    Ok(settings)
}

#[tauri::command]
pub async fn reminder_get_status(
    state: State<'_, AppState>,
) -> Result<ReminderPlatformStatus, String> {
    let s = state
        .settings
        .read()
        .map(|g| g.reminder.clone())
        .map_err(|_| "settings lock poisoned".to_string())?;
    Ok(reminder::get_reminder_status(&s))
}

#[tauri::command]
pub async fn reminder_update(
    state: State<'_, AppState>,
    reminder_settings: ReminderSettings,
) -> Result<ReminderPlatformStatus, String> {
    let status = reminder::apply_reminder_schedule(&reminder_settings)?;
    let mut updated = state
        .settings
        .read()
        .map(|g| g.clone())
        .map_err(|_| "settings lock poisoned".to_string())?;
    updated.reminder = status.settings.clone();
    save_settings(&updated).map_err(|e| e.to_string())?;
    if let Ok(mut guard) = state.settings.write() {
        *guard = updated;
    }
    Ok(status)
}

#[tauri::command]
pub async fn logs_get_entries(state: State<'_, AppState>) -> Result<Vec<LogEntry>, String> {
    Ok(state.logger.snapshot())
}

#[tauri::command]
pub async fn logs_export_text(state: State<'_, AppState>) -> Result<String, String> {
    Ok(state.logger.export_text())
}

// ---------- Manual GitHub Release Commands (PART 12) ----------

#[tauri::command]
pub async fn github_get_auth_status() -> Result<GithubAuthSummary, String> {
    Ok(github::get_auth_summary())
}

#[tauri::command]
pub async fn github_start_device_flow(client_id: String) -> Result<DeviceFlowStart, String> {
    github::start_device_flow(&client_id).await
}

#[tauri::command]
pub async fn github_poll_device_flow(
    client_id: String,
    device_code: String,
) -> Result<DeviceFlowPollStatus, String> {
    github::poll_device_flow(&client_id, &device_code).await
}

#[tauri::command]
pub async fn github_revoke_auth() -> Result<(), String> {
    github::revoke_local_auth()
}

#[tauri::command]
pub async fn github_fetch_releases(
    repo_url: String,
    client_id: String,
) -> Result<Vec<GithubReleaseInfo>, String> {
    github::fetch_releases(&repo_url, &client_id).await
}

#[tauri::command]
pub async fn github_download_asset(
    app: AppHandle,
    asset: GithubReleaseAsset,
    client_id: String,
) -> Result<ReleaseDownloadResult, String> {
    let name = asset.name.clone();
    github::download_release_asset(&asset, &client_id, |downloaded, total| {
        let _ = app.emit(
            "github-download-progress",
            ReleaseDownloadProgress {
                asset_name: name.clone(),
                downloaded,
                total,
            },
        );
    })
    .await
}

#[tauri::command]
pub fn gamepad_get_xinput_status() -> xinput::XInputStatus {
    xinput::current_status()
}

#[tauri::command]
pub async fn system_open_path_or_url(app: AppHandle, target: String) -> Result<(), String> {
    if target.starts_with("https://") || target.starts_with("http://") {
        app.opener()
            .open_url(&target, None::<&str>)
            .map_err(|e| format!("无法打开链接: {e}"))
    } else {
        app.opener()
            .open_path(&target, None::<&str>)
            .map_err(|e| format!("无法打开文件: {e}"))
    }
}
