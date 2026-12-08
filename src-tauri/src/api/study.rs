//! Classic study home, roadmap, learned records, calendar, daka, win streak & training hub RPCs
//! (`UserStudyApiService` `/rpc/user_study`).

use crate::thrift::compact::{CompactError, CompactReader, CompactType};
use crate::thrift::cookies::ClientContext;
use crate::thrift::http::{RpcError, ThriftHttpClient};
use serde::{Deserialize, Serialize};

pub const RPC_PATH: &str = "/rpc/user_study";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyHomeProgress {
    pub mastered: i32,
    pub learned: i32,
    pub total: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyHomeToday {
    pub learned: i32,
    pub learning_plan: i32,
    pub reviewed: i32,
    pub review_plan: i32,
    pub finished: bool,
    pub book_finished: bool,
    pub learning_finished_today: bool,
    pub learning_finished: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyHomeV2 {
    pub book_status: i32,
    pub progress: StudyHomeProgress,
    pub today: StudyHomeToday,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserRoadMapElementV2 {
    pub topic_id: i32,
    pub word_level_id: i32,
    pub tag_id: i32,
    pub options: Vec<i32>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserLearnedWordInfo {
    pub topic_id: i32,
    pub score: i32,
    pub used_time: i32,
    pub wrong_times: i32,
    pub done_times: i32,
    pub span_days: i32,
    pub update_days: i32,
    pub created_at: i64,
    pub spell_score: i32,
    pub listening_score: i32,
    pub chn_score: i32,
    pub review_round: i32,
}

/// Exact Thrift schema of `UserDoneWordRecord` used by `UserStudyApiService.update_done_data`
/// (verified from `classes14.dex` `UserDoneWordRecord$_Fields`).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserDoneWordRecord {
    pub word_topic_id: i32,
    pub current_score: i32,
    pub span_days: i32,
    pub used_time: i32,
    pub done_times: i32,
    pub wrong_times: i32,
    pub is_first_do_at_today: i32,
    pub tag_id: i32,
    pub spell_score: i32,
    pub listening_score: i32,
    pub chn_score: i32,
    pub review_round: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WinStreakStatus {
    pub enable: i32,
    pub win_streak_days: i32,
    pub latest_win_streak_date: i32,
    pub enable_experience_ranking: i32,
    pub task_status: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserDakaDate {
    pub year: i32,
    pub month: i32,
    pub day: i32,
    pub timestamp: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserDakaBaseInfo {
    pub total_daka_days: i32,
    pub daka_dates: Vec<UserDakaDate>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarDailyWord {
    pub topic_id: i32,
    pub word: String,
    pub mean: String,
    pub accent: String,
    pub audio_uri: String,
    pub word_level_id: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarDailyInfo {
    pub state: i32,
    pub hint: String,
    pub daily_word_count: i32,
    pub words: Vec<CalendarDailyWord>,
    pub resign_state: i32,
    pub resign_message: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserStudyConfig {
    pub fast_mode: i32,
    pub chn_mode: i32,
    pub listening_mode: i32,
    pub spell_mode: i32,
    pub extra_config: String,
    pub is_pi_mode: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserDakaShareInfo {
    pub total_daka_days: i32,
    pub total_words: i32,
    pub daka_dates: Vec<UserDakaDate>,
}

pub async fn get_study_home_v2(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
) -> Result<StudyHomeV2, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_study_home_v2",
            ctx,
            Some(access_token),
            true,
            2,
            |w| w.write_i32_field(1, book_id),
            |r, _| {
                let mut out = StudyHomeV2::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I32 => {
                        out.book_status = r.read_i32()?;
                        Ok(())
                    }
                    2 if f.field_type == CompactType::Struct => r.read_struct(|r, hf| match hf.field_id {
                        1 if hf.field_type == CompactType::Struct => r.read_struct(|r, pf| match pf.field_id {
                            1 if pf.field_type == CompactType::I32 => { out.progress.mastered = r.read_i32()?; Ok(()) }
                            2 if pf.field_type == CompactType::I32 => { out.progress.learned = r.read_i32()?; Ok(()) }
                            3 if pf.field_type == CompactType::I32 => { out.progress.total = r.read_i32()?; Ok(()) }
                            _ => r.skip(pf.field_type),
                        }),
                        2 if hf.field_type == CompactType::Struct => r.read_struct(|r, tf| match tf.field_id {
                            1 if tf.field_type == CompactType::I32 => { out.today.learned = r.read_i32()?; Ok(()) }
                            2 if tf.field_type == CompactType::I32 => { out.today.learning_plan = r.read_i32()?; Ok(()) }
                            3 if tf.field_type == CompactType::I32 => { out.today.reviewed = r.read_i32()?; Ok(()) }
                            4 if tf.field_type == CompactType::I32 => { out.today.review_plan = r.read_i32()?; Ok(()) }
                            5 => { out.today.finished = r.read_bool()?; Ok(()) }
                            6 => { out.today.book_finished = r.read_bool()?; Ok(()) }
                            7 => { out.today.learning_finished_today = r.read_bool()?; Ok(()) }
                            8 => { out.today.learning_finished = r.read_bool()?; Ok(()) }
                            _ => r.skip(tf.field_type),
                        }),
                        _ => r.skip(hf.field_type),
                    }),
                    _ => r.skip(f.field_type),
                })?;
                Ok(out)
            },
        )
        .await
}

pub async fn roadmap_by_word_level_v2(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
) -> Result<Vec<UserRoadMapElementV2>, RpcError> {
    client
        .call(
            RPC_PATH,
            "roadmap_by_word_level_v2",
            ctx,
            Some(access_token),
            true,
            2,
            |w| w.write_i32_field(1, book_id),
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut list = Vec::with_capacity(len);
                for _ in 0..len {
                    let mut el = UserRoadMapElementV2::default();
                    r.read_struct(|r, f| match f.field_id {
                        1 if f.field_type == CompactType::I32 => { el.topic_id = r.read_i32()?; Ok(()) }
                        2 if f.field_type == CompactType::I32 => { el.word_level_id = r.read_i32()?; Ok(()) }
                        3 if f.field_type == CompactType::I32 => { el.tag_id = r.read_i32()?; Ok(()) }
                        4 if f.field_type == CompactType::List => {
                            let (_, olen) = r.read_list_begin()?;
                            for _ in 0..olen {
                                el.options.push(r.read_i32()?);
                            }
                            Ok(())
                        }
                        _ => r.skip(f.field_type),
                    })?;
                    list.push(el);
                }
                Ok(list)
            },
        )
        .await
}

pub async fn get_learned_words_list(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
) -> Result<Vec<UserLearnedWordInfo>, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_learned_words_list",
            ctx,
            Some(access_token),
            true,
            2,
            |w| w.write_i32_field(1, book_id),
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut list = Vec::with_capacity(len);
                for _ in 0..len {
                    let mut item = UserLearnedWordInfo::default();
                    r.read_struct(|r, f| match f.field_id {
                        1 if f.field_type == CompactType::I32 => { item.topic_id = r.read_i32()?; Ok(()) }
                        2 if f.field_type == CompactType::I32 => { item.score = r.read_i32()?; Ok(()) }
                        3 if f.field_type == CompactType::I32 => { item.used_time = r.read_i32()?; Ok(()) }
                        4 if f.field_type == CompactType::I32 => { item.wrong_times = r.read_i32()?; Ok(()) }
                        5 if f.field_type == CompactType::I32 => { item.done_times = r.read_i32()?; Ok(()) }
                        6 if f.field_type == CompactType::I32 => { item.span_days = r.read_i32()?; Ok(()) }
                        7 if f.field_type == CompactType::I32 => { item.update_days = r.read_i32()?; Ok(()) }
                        8 if f.field_type == CompactType::I64 => { item.created_at = r.read_i64()?; Ok(()) }
                        9 if f.field_type == CompactType::I32 => { item.spell_score = r.read_i32()?; Ok(()) }
                        10 if f.field_type == CompactType::I32 => { item.listening_score = r.read_i32()?; Ok(()) }
                        11 if f.field_type == CompactType::I32 => { item.chn_score = r.read_i32()?; Ok(()) }
                        12 if f.field_type == CompactType::I32 => { item.review_round = r.read_i32()?; Ok(()) }
                        _ => r.skip(f.field_type),
                    })?;
                    list.push(item);
                }
                Ok(list)
            },
        )
        .await
}

pub async fn update_done_data(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    last_sync_at: i64,
    records: &[UserDoneWordRecord],
    current_word_level_id: i32,
    is_today_completed: bool,
) -> Result<i32, RpcError> {
    client
        .call(
            RPC_PATH,
            "update_done_data",
            ctx,
            Some(access_token),
            true,
            1, // write RPC: never blindly retry on ambiguous response
            |w| {
                w.write_i64_field(1, last_sync_at);
                w.write_list_field(2, CompactType::Struct, records, |w, rec| {
                    w.write_struct_begin();
                    w.write_i32_field(1, rec.word_topic_id);
                    w.write_i32_field(2, rec.current_score);
                    w.write_i32_field(3, rec.span_days);
                    w.write_i32_field(4, rec.used_time);
                    w.write_i32_field(5, rec.done_times);
                    w.write_i32_field(6, rec.wrong_times);
                    w.write_i32_field(7, rec.is_first_do_at_today);
                    w.write_i32_field(8, rec.tag_id);
                    w.write_i32_field(9, rec.spell_score);
                    w.write_i32_field(10, rec.listening_score);
                    w.write_i32_field(11, rec.chn_score);
                    w.write_i32_field(12, rec.review_round);
                    w.write_struct_end();
                });
                w.write_i32_field(3, current_word_level_id);
                w.write_bool_field(4, is_today_completed);
            },
            |r, _| r.read_i32(),
        )
        .await
}

pub async fn win_streak_status(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    client_date: i32,
) -> Result<WinStreakStatus, RpcError> {
    client
        .call(
            RPC_PATH,
            "win_streak_status",
            ctx,
            Some(access_token),
            true,
            2,
            |w| w.write_i32_field(1, client_date),
            |r, _| {
                let mut s = WinStreakStatus::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I32 => { s.enable = r.read_i32()?; Ok(()) }
                    2 if f.field_type == CompactType::I32 => { s.win_streak_days = r.read_i32()?; Ok(()) }
                    3 if f.field_type == CompactType::I32 => { s.latest_win_streak_date = r.read_i32()?; Ok(()) }
                    4 if f.field_type == CompactType::I32 => { s.enable_experience_ranking = r.read_i32()?; Ok(()) }
                    5 if f.field_type == CompactType::I32 => { s.task_status = r.read_i32()?; Ok(()) }
                    _ => r.skip(f.field_type),
                })?;
                Ok(s)
            },
        )
        .await
}

/// Official WinStreak record submission (`UserStudyApiService.submit_win_streak_records`).
/// Verified from `WinningStreakImpl`: `client_date` and `win_streak_dates` are `yyyyMMdd` i32 values.
pub async fn submit_win_streak_records(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    client_date: i32,
    win_streak_dates: &[i32],
) -> Result<(), RpcError> {
    client
        .call_void(
            RPC_PATH,
            "submit_win_streak_records",
            ctx,
            Some(access_token),
            true,
            1, // write RPC: single attempt
            |w| {
                w.write_i32_field(1, client_date);
                w.write_list_field(2, CompactType::I32, win_streak_dates, |w, d| w.write_i32(*d));
            },
        )
        .await
}

pub async fn get_calendar_daily_info(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    date_yyyymmdd: i32,
    page_offset: i32,
    page_size: i32,
) -> Result<CalendarDailyInfo, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_calendar_daily_info",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_i32_field(1, date_yyyymmdd);
                w.write_i32_field(2, page_offset);
                w.write_i32_field(3, page_size);
            },
            |r, _| {
                let mut info = CalendarDailyInfo::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I32 => { info.state = r.read_i32()?; Ok(()) }
                    2 if f.field_type == CompactType::Binary => { info.hint = r.read_string()?; Ok(()) }
                    3 if f.field_type == CompactType::I32 => { info.daily_word_count = r.read_i32()?; Ok(()) }
                    4 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            let mut w = CalendarDailyWord::default();
                            r.read_struct(|r, wf| match wf.field_id {
                                1 if wf.field_type == CompactType::I32 => { w.topic_id = r.read_i32()?; Ok(()) }
                                2 if wf.field_type == CompactType::Binary => { w.word = r.read_string()?; Ok(()) }
                                3 if wf.field_type == CompactType::Binary => { w.mean = r.read_string()?; Ok(()) }
                                4 if wf.field_type == CompactType::Binary => { w.accent = r.read_string()?; Ok(()) }
                                5 if wf.field_type == CompactType::Binary => { w.audio_uri = r.read_string()?; Ok(()) }
                                6 if wf.field_type == CompactType::I32 => { w.word_level_id = r.read_i32()?; Ok(()) }
                                _ => r.skip(wf.field_type),
                            })?;
                            info.words.push(w);
                        }
                        Ok(())
                    }
                    5 if f.field_type == CompactType::I32 => { info.resign_state = r.read_i32()?; Ok(()) }
                    6 if f.field_type == CompactType::Binary => { info.resign_message = r.read_string()?; Ok(()) }
                    _ => r.skip(f.field_type),
                })?;
                Ok(info)
            },
        )
        .await
}

pub async fn get_daka_base_info(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    begin: &UserDakaDate,
    end: &UserDakaDate,
) -> Result<UserDakaBaseInfo, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_daka_base_info",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_struct_field(1, |w| write_daka_date(w, begin));
                w.write_struct_field(2, |w| write_daka_date(w, end));
            },
            |r, _| {
                let mut info = UserDakaBaseInfo::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I32 => { info.total_daka_days = r.read_i32()?; Ok(()) }
                    2 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            info.daka_dates.push(read_daka_date(r)?);
                        }
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(info)
            },
        )
        .await
}

pub async fn user_daka_v2(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
    count: i32,
    client_date: &UserDakaDate,
    timezone: &str,
) -> Result<UserDakaShareInfo, RpcError> {
    client
        .call(
            RPC_PATH,
            "user_daka_v2",
            ctx,
            Some(access_token),
            true,
            1,
            |w| {
                w.write_struct_field(1, |w| {
                    w.write_i32_field(1, book_id);
                    w.write_i32_field(2, count);
                    w.write_list_field(3, CompactType::Struct, &[client_date.clone()], |w, d| {
                        w.write_struct_begin();
                        write_daka_date(w, d);
                        w.write_struct_end();
                    });
                    w.write_string_field(4, timezone);
                    w.write_struct_field(5, |w| write_daka_date(w, client_date));
                });
            },
            |r, _| {
                let mut share = UserDakaShareInfo::default();
                r.read_struct(|r, f| match f.field_id {
                    7 if f.field_type == CompactType::I32 => { share.total_daka_days = r.read_i32()?; Ok(()) }
                    8 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len { share.daka_dates.push(read_daka_date(r)?); }
                        Ok(())
                    }
                    12 if f.field_type == CompactType::I32 => { share.total_words = r.read_i32()?; Ok(()) }
                    _ => r.skip(f.field_type),
                })?;
                Ok(share)
            },
        )
        .await
}

pub async fn get_user_study_config(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<UserStudyConfig, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_user_study_config",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| {
                let mut cfg = UserStudyConfig::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I32 => { cfg.fast_mode = r.read_i32()?; Ok(()) }
                    2 if f.field_type == CompactType::I32 => { cfg.chn_mode = r.read_i32()?; Ok(()) }
                    3 if f.field_type == CompactType::I32 => { cfg.listening_mode = r.read_i32()?; Ok(()) }
                    4 if f.field_type == CompactType::I32 => { cfg.spell_mode = r.read_i32()?; Ok(()) }
                    5 if f.field_type == CompactType::Binary => { cfg.extra_config = r.read_string()?; Ok(()) }
                    6 => { cfg.is_pi_mode = r.read_bool()?; Ok(()) }
                    _ => r.skip(f.field_type),
                })?;
                Ok(cfg)
            },
        )
        .await
}

fn write_daka_date(w: &mut crate::thrift::compact::CompactWriter, d: &UserDakaDate) {
    w.write_i32_field(1, d.year);
    w.write_i32_field(2, d.month);
    w.write_i32_field(3, d.day);
    w.write_i64_field(4, d.timestamp);
}

fn read_daka_date(r: &mut CompactReader<'_>) -> Result<UserDakaDate, CompactError> {
    let mut d = UserDakaDate::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::I32 => { d.year = r.read_i32()?; Ok(()) }
        2 if f.field_type == CompactType::I32 => { d.month = r.read_i32()?; Ok(()) }
        3 if f.field_type == CompactType::I32 => { d.day = r.read_i32()?; Ok(()) }
        4 if f.field_type == CompactType::I64 => { d.timestamp = r.read_i64()?; Ok(()) }
        _ => r.skip(f.field_type),
    })?;
    Ok(d)
}
