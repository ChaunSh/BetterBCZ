//! Modern Round-Based Study, Sync & AI Quiz client (`GameApiService` `/rpc/game` on `game.baicizhan.com`).

use crate::thrift::compact::{CompactError, CompactReader, CompactType};
use crate::thrift::cookies::ClientContext;
use crate::thrift::http::{RpcError, ThriftHttpClient};
use serde::{Deserialize, Serialize};

pub const RPC_PATH: &str = "/rpc/game";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyRecordItem {
    pub topic_id: i32,
    pub stage: i32,
    pub is_killed: bool,
    pub half_time: i32,
    pub next_review_time: i32,
    pub learn_time: i32,
    pub last_modify_time: i64,
    pub correct_times: i32,
    pub attempt_times: i32,
    pub usage_time: i32,
    pub review_count: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyRecordResponse {
    pub study_records: Vec<StudyRecordItem>,
    pub version: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoadmapInfo {
    pub topic_ids: Vec<i32>,
    pub version: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoundWordItem {
    pub topic_id: i32,
    pub half_day: i32,
    pub half_day_updated: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoundInfo {
    pub round_id: String,
    pub round_cate: i32,
    pub life_count: i32,
    pub words: Vec<RoundWordItem>,
    pub round_type: i32,
    pub round_time: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoundResponse {
    pub round_info: RoundInfo,
    pub plan_version: i64,
    pub round_continue: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FinishRoundRequest {
    pub round_id: String,
    pub local_version: i64,
    pub words: Vec<StudyRecordItem>,
    pub study_score: i32,
    pub combo: i32,
    pub correct_rate: i32,
    pub life_count: i32,
    pub cake_spell_challenge: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FinishRoundResponse {
    pub study_record_version: i64,
    pub plan_version: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiQuizAccuracyRsp {
    pub accuracy_30d: i32,
    pub answered_count: i32,
    pub correct_count: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiQuizWordItem {
    pub id: i64,
    pub topic_id: i32,
    pub source_type: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiQuizSessionInfo {
    pub session_id: i64,
    pub words: Vec<AiQuizWordItem>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiQuizSubmitAnswerRsp {
    pub status: i32,
    pub copper: i32,
    pub recognized_text: String,
    pub judge_reason: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameBookInfo {
    pub book_id: i32,
    pub book_name: String,
    pub total_count: i32,
    pub learned: i32,
    pub mastered: i32,
    pub cover: String,
    pub status: i32,
    pub remain_day: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameTodayLearnInfo {
    pub learned: i32,
    pub reviewed: i32,
    pub group_plan: i32,
    pub finish_group: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameStudyHomeInfo {
    pub book: GameBookInfo,
    pub learn_info: GameTodayLearnInfo,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GamePlanEntry {
    pub book_id: i32,
    pub book_name: String,
    pub count_per_round: i32,
    pub target_round: i32,
    pub finish_round: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GamePlansHomeBundle {
    pub active_book_ids: Vec<i32>,
    pub plans: Vec<GamePlanEntry>,
}

pub async fn get_home(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<GameStudyHomeInfo, RpcError> {
    client
        .call(
            RPC_PATH,
            "home",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| {
                let mut out = GameStudyHomeInfo::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::Struct => r.read_struct(|r, bf| match bf.field_id {
                        1 if bf.field_type == CompactType::I32 => { out.book.book_id = r.read_i32()?; Ok(()) }
                        2 if bf.field_type == CompactType::Binary => { out.book.book_name = r.read_string()?; Ok(()) }
                        3 if bf.field_type == CompactType::I32 => { out.book.total_count = r.read_i32()?; Ok(()) }
                        4 if bf.field_type == CompactType::I32 => { out.book.learned = r.read_i32()?; Ok(()) }
                        5 if bf.field_type == CompactType::I32 => { out.book.mastered = r.read_i32()?; Ok(()) }
                        6 if bf.field_type == CompactType::Binary => { out.book.cover = r.read_string()?; Ok(()) }
                        7 if bf.field_type == CompactType::I32 => { out.book.status = r.read_i32()?; Ok(()) }
                        8 if bf.field_type == CompactType::I32 => { out.book.remain_day = r.read_i32()?; Ok(()) }
                        _ => r.skip(bf.field_type),
                    }),
                    2 if f.field_type == CompactType::Struct => r.read_struct(|r, lf| match lf.field_id {
                        1 if lf.field_type == CompactType::I32 => { out.learn_info.learned = r.read_i32()?; Ok(()) }
                        2 if lf.field_type == CompactType::I32 => { out.learn_info.reviewed = r.read_i32()?; Ok(()) }
                        7 if lf.field_type == CompactType::I32 => { out.learn_info.group_plan = r.read_i32()?; Ok(()) }
                        8 if lf.field_type == CompactType::I32 => { out.learn_info.finish_group = r.read_i32()?; Ok(()) }
                        _ => r.skip(lf.field_type),
                    }),
                    _ => r.skip(f.field_type),
                })?;
                Ok(out)
            },
        )
        .await
}

pub async fn get_home_v2(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<GamePlansHomeBundle, RpcError> {
    client
        .call(
            RPC_PATH,
            "home_v2",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| {
                let mut out = GamePlansHomeBundle::default();
                r.read_struct(|r, f| match f.field_id {
                    3 if f.field_type == CompactType::Struct => r.read_struct(|r, af| match af.field_id {
                        1 if af.field_type == CompactType::List => {
                            let (_, len) = r.read_list_begin()?;
                            for _ in 0..len {
                                out.active_book_ids.push(r.read_i32()?);
                            }
                            Ok(())
                        }
                        _ => r.skip(af.field_type),
                    }),
                    4 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            let mut entry = GamePlanEntry::default();
                            r.read_struct(|r, pf| match pf.field_id {
                                1 if pf.field_type == CompactType::Struct => r.read_struct(|r, bf| match bf.field_id {
                                    1 if bf.field_type == CompactType::I32 => { entry.book_id = r.read_i32()?; Ok(()) }
                                    2 if bf.field_type == CompactType::Binary => { entry.book_name = r.read_string()?; Ok(()) }
                                    4 if bf.field_type == CompactType::I32 => { entry.count_per_round = r.read_i32()?; Ok(()) }
                                    _ => r.skip(bf.field_type),
                                }),
                                2 if pf.field_type == CompactType::Struct => r.read_struct(|r, pr| match pr.field_id {
                                    1 if pr.field_type == CompactType::I32 => { entry.target_round = r.read_i32()?; Ok(()) }
                                    2 if pr.field_type == CompactType::I32 => { entry.finish_round = r.read_i32()?; Ok(()) }
                                    _ => r.skip(pr.field_type),
                                }),
                                _ => r.skip(pf.field_type),
                            })?;
                            out.plans.push(entry);
                        }
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(out)
            },
        )
        .await
}

pub async fn select_game_book(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
    group_count: i32,
) -> Result<GamePlanEntry, RpcError> {
    client
        .call(
            RPC_PATH,
            "select_game_book",
            ctx,
            Some(access_token),
            true,
            1, // write RPC: single attempt
            |w| {
                w.write_i32_field(1, book_id);
                w.write_i32_field(2, group_count);
            },
            |r, _| {
                // Returns UserPlanInfo { 1: book_info, 2: plan_progress, 3: plan_version }
                let mut entry = GamePlanEntry {
                    book_id,
                    target_round: group_count,
                    ..Default::default()
                };
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::Struct => r.read_struct(|r, bf| match bf.field_id {
                        1 if bf.field_type == CompactType::I32 => { entry.book_id = r.read_i32()?; Ok(()) }
                        2 if bf.field_type == CompactType::Binary => { entry.book_name = r.read_string()?; Ok(()) }
                        4 if bf.field_type == CompactType::I32 => { entry.count_per_round = r.read_i32()?; Ok(()) }
                        _ => r.skip(bf.field_type),
                    }),
                    2 if f.field_type == CompactType::Struct => r.read_struct(|r, pr| match pr.field_id {
                        1 if pr.field_type == CompactType::I32 => { entry.target_round = r.read_i32()?; Ok(()) }
                        2 if pr.field_type == CompactType::I32 => { entry.finish_round = r.read_i32()?; Ok(()) }
                        _ => r.skip(pr.field_type),
                    }),
                    _ => r.skip(f.field_type),
                })?;
                Ok(entry)
            },
        )
        .await
}

pub async fn get_roadmap(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
) -> Result<RoadmapInfo, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_roadmap",
            ctx,
            Some(access_token),
            true,
            2,
            |w| w.write_i32_field(1, book_id),
            |r, _| {
                let mut info = RoadmapInfo::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            info.topic_ids.push(r.read_i32()?);
                        }
                        Ok(())
                    }
                    2 if f.field_type == CompactType::I64 => {
                        info.version = r.read_i64()?;
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(info)
            },
        )
        .await
}

pub async fn get_study_record(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
) -> Result<StudyRecordResponse, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_study_record",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_struct_field(1, |w| {
                    w.write_i32_field(1, book_id);
                    w.write_bool_field(2, true);
                    w.write_bool_field(3, false);
                });
            },
            |r, _| {
                let mut rsp = StudyRecordResponse::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            rsp.study_records.push(read_study_record_item(r)?);
                        }
                        Ok(())
                    }
                    4 if f.field_type == CompactType::I64 => {
                        rsp.version = r.read_i64()?;
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(rsp)
            },
        )
        .await
}

pub async fn start_round(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
    words: &[RoundWordItem],
    study_record_version: i64,
    round_type: i32,
    round_cate: i32,
) -> Result<RoundResponse, RpcError> {
    client
        .call(
            RPC_PATH,
            "start_round",
            ctx,
            Some(access_token),
            true,
            1,
            |w| {
                w.write_struct_field(1, |w| {
                    w.write_i32_field(1, book_id);
                    w.write_list_field(2, CompactType::Struct, words, |w, item| {
                        w.write_struct_begin();
                        w.write_i32_field(1, item.topic_id);
                        w.write_i32_field(2, item.half_day);
                        w.write_i32_field(3, item.half_day_updated);
                        w.write_struct_end();
                    });
                    w.write_i64_field(3, study_record_version);
                    w.write_i32_field(4, chrono::Utc::now().timestamp() as i32);
                    w.write_i32_field(5, round_type);
                    w.write_i32_field(6, round_cate);
                });
            },
            |r, _| {
                let mut rsp = RoundResponse::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::Struct => {
                        r.read_struct(|r, rf| match rf.field_id {
                            1 if rf.field_type == CompactType::Binary => { rsp.round_info.round_id = r.read_string()?; Ok(()) }
                            2 if rf.field_type == CompactType::I32 => { rsp.round_info.round_cate = r.read_i32()?; Ok(()) }
                            3 if rf.field_type == CompactType::I32 => { rsp.round_info.life_count = r.read_i32()?; Ok(()) }
                            4 if rf.field_type == CompactType::List => {
                                let (_, len) = r.read_list_begin()?;
                                for _ in 0..len {
                                    let mut w = RoundWordItem::default();
                                    r.read_struct(|r, wf| match wf.field_id {
                                        1 if wf.field_type == CompactType::I32 => { w.topic_id = r.read_i32()?; Ok(()) }
                                        2 if wf.field_type == CompactType::I32 => { w.half_day = r.read_i32()?; Ok(()) }
                                        3 if wf.field_type == CompactType::I32 => { w.half_day_updated = r.read_i32()?; Ok(()) }
                                        _ => r.skip(wf.field_type),
                                    })?;
                                    rsp.round_info.words.push(w);
                                }
                                Ok(())
                            }
                            5 if rf.field_type == CompactType::I32 => { rsp.round_info.round_type = r.read_i32()?; Ok(()) }
                            6 if rf.field_type == CompactType::I32 => { rsp.round_info.round_time = r.read_i32()?; Ok(()) }
                            _ => r.skip(rf.field_type),
                        })
                    }
                    2 if f.field_type == CompactType::I64 => { rsp.plan_version = r.read_i64()?; Ok(()) }
                    3 if f.field_type == CompactType::I32 => { rsp.round_continue = r.read_i32()?; Ok(()) }
                    _ => r.skip(f.field_type),
                })?;
                Ok(rsp)
            },
        )
        .await
}

pub async fn finish_round(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    req: &FinishRoundRequest,
) -> Result<FinishRoundResponse, RpcError> {
    client
        .call(
            RPC_PATH,
            "finish_round",
            ctx,
            Some(access_token),
            true,
            1,
            |w| {
                w.write_struct_field(1, |w| {
                    w.write_string_field(1, &req.round_id);
                    w.write_i64_field(2, req.local_version);
                    w.write_list_field(3, CompactType::Struct, &req.words, |w, rec| {
                        w.write_struct_begin();
                        write_study_record_item(w, rec);
                        w.write_struct_end();
                    });
                    w.write_i32_field(4, req.study_score);
                    w.write_i32_field(5, req.combo);
                    w.write_i32_field(6, req.correct_rate);
                    w.write_i32_field(7, req.life_count);
                    w.write_bool_field(8, req.cake_spell_challenge);
                });
            },
            |r, _| {
                let mut rsp = FinishRoundResponse::default();
                r.read_struct(|r, f| match f.field_id {
                    3 if f.field_type == CompactType::I64 => { rsp.study_record_version = r.read_i64()?; Ok(()) }
                    4 if f.field_type == CompactType::I64 => { rsp.plan_version = r.read_i64()?; Ok(()) }
                    _ => r.skip(f.field_type),
                })?;
                Ok(rsp)
            },
        )
        .await
}

pub async fn submit_study_record(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    local_version: i64,
    book_id: i32,
    words: &[StudyRecordItem],
) -> Result<i64, RpcError> {
    client
        .call(
            RPC_PATH,
            "submit_study_record",
            ctx,
            Some(access_token),
            true,
            1,
            |w| {
                w.write_struct_field(1, |w| {
                    w.write_i64_field(1, local_version);
                    w.write_i32_field(2, book_id);
                    w.write_list_field(3, CompactType::Struct, words, |w, rec| {
                        w.write_struct_begin();
                        write_study_record_item(w, rec);
                        w.write_struct_end();
                    });
                });
            },
            |r, _| r.read_i64(),
        )
        .await
}

pub async fn ai_quiz_get_accuracy_30d(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<AiQuizAccuracyRsp, RpcError> {
    client
        .call(
            RPC_PATH,
            "ai_quiz_get_accuracy_30d",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| {
                let mut rsp = AiQuizAccuracyRsp::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I32 => { rsp.accuracy_30d = r.read_i32()?; Ok(()) }
                    2 if f.field_type == CompactType::I32 => { rsp.answered_count = r.read_i32()?; Ok(()) }
                    3 if f.field_type == CompactType::I32 => { rsp.correct_count = r.read_i32()?; Ok(()) }
                    _ => r.skip(f.field_type),
                })?;
                Ok(rsp)
            },
        )
        .await
}

pub async fn ai_quiz_start_session(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
    topic_count: i32,
) -> Result<AiQuizSessionInfo, RpcError> {
    client
        .call(
            RPC_PATH,
            "ai_quiz_start_session",
            ctx,
            Some(access_token),
            true,
            1,
            |w| {
                w.write_struct_field(1, |w| {
                    w.write_i32_field(1, book_id);
                    w.write_i32_field(2, topic_count);
                    w.write_i32_field(3, 2); // TrainingPage
                });
            },
            |r, _| {
                let mut info = AiQuizSessionInfo::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I64 => { info.session_id = r.read_i64()?; Ok(()) }
                    2 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            let mut it = AiQuizWordItem::default();
                            r.read_struct(|r, wf| match wf.field_id {
                                1 if wf.field_type == CompactType::I64 => { it.id = r.read_i64()?; Ok(()) }
                                2 if wf.field_type == CompactType::I32 => { it.topic_id = r.read_i32()?; Ok(()) }
                                3 if wf.field_type == CompactType::I32 => { it.source_type = r.read_i32()?; Ok(()) }
                                _ => r.skip(wf.field_type),
                            })?;
                            info.words.push(it);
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

pub async fn ai_quiz_submit_answer(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    item_id: i64,
    meaning: &str,
    finish_session: bool,
) -> Result<AiQuizSubmitAnswerRsp, RpcError> {
    client
        .call(
            RPC_PATH,
            "ai_quiz_submit_answer",
            ctx,
            Some(access_token),
            true,
            1,
            |w| {
                w.write_struct_field(1, |w| {
                    w.write_i64_field(1, item_id);
                    w.write_string_field(2, meaning);
                    w.write_bool_field(3, finish_session);
                });
            },
            |r, _| {
                let mut rsp = AiQuizSubmitAnswerRsp::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I32 => { rsp.status = r.read_i32()?; Ok(()) }
                    2 if f.field_type == CompactType::I32 => { rsp.copper = r.read_i32()?; Ok(()) }
                    3 if f.field_type == CompactType::Binary => { rsp.recognized_text = r.read_string()?; Ok(()) }
                    4 if f.field_type == CompactType::Binary => { rsp.judge_reason = r.read_string()?; Ok(()) }
                    _ => r.skip(f.field_type),
                })?;
                Ok(rsp)
            },
        )
        .await
}

fn write_study_record_item(w: &mut crate::thrift::compact::CompactWriter, rec: &StudyRecordItem) {
    w.write_i32_field(1, rec.topic_id);
    w.write_i32_field(2, rec.stage);
    w.write_bool_field(3, rec.is_killed);
    w.write_i32_field(4, rec.half_time);
    w.write_i32_field(5, rec.next_review_time);
    w.write_i32_field(6, rec.learn_time);
    w.write_i64_field(7, rec.last_modify_time);
    w.write_i32_field(8, rec.correct_times);
    w.write_i32_field(9, rec.attempt_times);
    w.write_i32_field(10, rec.usage_time);
    w.write_i32_field(11, rec.review_count);
}

fn read_study_record_item(r: &mut CompactReader<'_>) -> Result<StudyRecordItem, CompactError> {
    let mut rec = StudyRecordItem::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::I32 => { rec.topic_id = r.read_i32()?; Ok(()) }
        2 if f.field_type == CompactType::I32 => { rec.stage = r.read_i32()?; Ok(()) }
        3 => { rec.is_killed = r.read_bool()?; Ok(()) }
        4 if f.field_type == CompactType::I32 => { rec.half_time = r.read_i32()?; Ok(()) }
        5 if f.field_type == CompactType::I32 => { rec.next_review_time = r.read_i32()?; Ok(()) }
        6 if f.field_type == CompactType::I32 => { rec.learn_time = r.read_i32()?; Ok(()) }
        7 if f.field_type == CompactType::I64 => { rec.last_modify_time = r.read_i64()?; Ok(()) }
        8 if f.field_type == CompactType::I32 => { rec.correct_times = r.read_i32()?; Ok(()) }
        9 if f.field_type == CompactType::I32 => { rec.attempt_times = r.read_i32()?; Ok(()) }
        10 if f.field_type == CompactType::I32 => { rec.usage_time = r.read_i32()?; Ok(()) }
        11 if f.field_type == CompactType::I32 => { rec.review_count = r.read_i32()?; Ok(()) }
        _ => r.skip(f.field_type),
    })?;
    Ok(rec)
}
