//! ResourceService (`/rpc/resource`), StrategyApiService (`/rpc/strategy`), and on-demand ZPK fetcher.
//! Strictly enforces server VIP / quota entitlements without bypassing paywalls.

use crate::storage::app_cache_dir;
use crate::thrift::compact::{CompactError, CompactReader, CompactType};
use crate::thrift::cookies::ClientContext;
use crate::thrift::http::{RpcError, ThriftHttpClient};
use crate::zpk::ZpkArchive;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

pub const RESOURCE_RPC_PATH: &str = "/rpc/resource_api";
pub const STRATEGY_RPC_PATH: &str = "/rpc/strategy";
pub const CDN_HOSTS: &[&str] = &[
    "https://7n.bczcdn.com",
    "https://ali.bczcdn.com",
    "https://yd.bczcdn.com",
];

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopicKey {
    pub topic_id: i32,
    pub word_level_id: i32,
    pub tag_id: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZpkInfo {
    pub topic_key: TopicKey,
    pub zpk_uri: String,
    pub zpk_md5: String,
    pub zpk_size: i64,
    pub zpk_version: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordMedia {
    pub topic_id: i32,
    pub m4a_audio_path: String,
    pub amr_audio_path: String,
    pub tv_path: String,
    pub tv_snapshot_path: String,
    pub word: String,
    pub word_mean_cn: String,
    pub word_type: String,
    pub word_sentence: String,
    pub fm_updated_at: i64,
    pub tv_updated_at: i64,
    pub poster_updated_at: i64,
    pub poster_zpk: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordBasicInfo {
    pub topic_id: i32,
    pub word: String,
    pub accent_usa: String,
    pub accent_uk: String,
    pub accent_usa_audio_uri: String,
    pub accent_uk_audio_uri: String,
    pub deformation_img_uri: String,
    pub etyma: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeanInfo {
    pub id: i64,
    pub topic_id: i32,
    pub mean_type: String,
    pub mean: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SentenceInfo {
    pub id: i64,
    pub topic_id: i32,
    pub chn_mean_id: i64,
    pub sentence: String,
    pub sentence_trans: String,
    pub highlight_phrase: String,
    pub img_uri: String,
    pub audio_uri: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordDictV2 {
    pub word_basic_info: Option<WordBasicInfo>,
    pub chn_means: Vec<MeanInfo>,
    pub en_means: Vec<MeanInfo>,
    pub sentences: Vec<SentenceInfo>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordListWordMetaV2 {
    pub topic_key: TopicKey,
    pub word: String,
    pub mean_cn: String,
    pub accent_usa_audio_uri: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopicResourceV2 {
    pub zpk_info: Option<ZpkInfo>,
    pub dict: Option<WordDictV2>,
    pub media: Option<WordMedia>,
    pub raw_v3_json: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExamFreqConfig {
    pub exam_id: i32,
    pub exam_name: String,
    pub freq_prefix: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookConfig {
    pub book_id: i32,
    pub exam_freq: Option<ExamFreqConfig>,
    pub regions: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeanExamPage {
    pub count: i32,
    pub recent: i32,
    pub top_section: String,
    pub top_section_percent: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardReviewWordItem {
    pub topic_id: i32,
    pub score: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordRadioTopic {
    pub book_id: i64,
    pub topic_id: i64,
    pub topic: String,
    pub book_name: String,
    pub word_audio: String,
    pub meaning_audio: String,
    pub slow_read_audio: String,
    pub spelling_audio: String,
    pub root_affix_audio: String,
    pub exam_focus_audio: String,
    pub context_audio: String,
    pub phrase_audio: String,
    pub recall_audio: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordRadioTopicPage {
    pub total: i64,
    pub page: i32,
    pub page_size: i32,
    pub items: Vec<WordRadioTopic>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserEntitlement {
    pub entitlement_key: String,
    pub expire_time: i64,
    pub max_value: i32,
    pub current_value: i32,
    pub next_recovery_time: i64,
    pub next_recovery_amount: i32,
    pub recovery_interval: i32,
    pub member_type: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserEntitlementInfos {
    pub member_info: Option<UserEntitlement>,
    pub word_energy_info: Option<UserEntitlement>,
    pub sentence_energy_info: Option<UserEntitlement>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardPointFreeConsumeResult {
    pub success: bool,
    pub scene_key: String,
    pub total_count: i32,
    pub remaining_count: i32,
    pub window_start_time: i64,
    pub refresh_time: i64,
    pub failure_reason: String,
}

/// Official `CardPointFreeQuotaResult` from `StrategyApiService.query_card_point_free_count`
/// (verified from `classes14.dex`).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardPointFreeQuotaResult {
    pub scene_key: String,
    pub total_count: i32,
    pub remaining_count: i32,
    pub window_start_time: i64,
    pub refresh_time: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordRootEntry {
    pub root: String,
    pub explain: String,
    pub words: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordRootRes {
    pub roots: Vec<WordRootEntry>,
    pub word_pack_count: usize,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnpackedZpkPayload {
    pub topic_id: i32,
    pub files: Vec<String>,
    pub meta_json: Option<String>,
    pub data_uris: HashMap<String, String>,
}

pub async fn get_topic_resource_v3(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    topic_id: i32,
) -> Result<String, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_topic_resource_v3",
            ctx,
            Some(access_token),
            true,
            2,
            |w| w.write_i32_field(1, topic_id),
            |r, _| r.read_string(),
        )
        .await
}

pub async fn get_topic_resource_v2(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    key: &TopicKey,
    channel: i32,
) -> Result<TopicResourceV2, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_topic_resource_v2",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_struct_field(1, |w| write_topic_key(w, key));
                w.write_i32_field(2, channel);
                w.write_bool_field(3, true); // with_zpk
                w.write_bool_field(4, true); // with_dict
                w.write_bool_field(5, true); // with_dict_wiki
                w.write_bool_field(6, true); // with_media
                w.write_bool_field(7, true); // with_similar_words
            },
            |r, _| {
                let mut res = TopicResourceV2::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::Struct => {
                        res.zpk_info = Some(read_zpk_info(r)?);
                        Ok(())
                    }
                    2 if f.field_type == CompactType::Struct => {
                        res.dict = Some(read_word_dict_v2(r)?);
                        Ok(())
                    }
                    4 if f.field_type == CompactType::Struct => {
                        res.media = Some(read_word_media(r)?);
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(res)
            },
        )
        .await
}

pub async fn get_zpk_infos(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    keys: &[TopicKey],
) -> Result<Vec<ZpkInfo>, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_zpk_infos",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_list_field(1, CompactType::Struct, keys, |w, k| {
                    w.write_struct_begin();
                    write_topic_key(w, k);
                    w.write_struct_end();
                });
            },
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut out = Vec::with_capacity(len);
                for _ in 0..len {
                    out.push(read_zpk_info(r)?);
                }
                Ok(out)
            },
        )
        .await
}

pub async fn get_word_list_word_meta_v2(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    keys: &[TopicKey],
) -> Result<Vec<WordListWordMetaV2>, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_word_list_word_meta_v2",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_list_field(1, CompactType::Struct, keys, |w, k| {
                    w.write_struct_begin();
                    write_topic_key(w, k);
                    w.write_struct_end();
                });
            },
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut out = Vec::with_capacity(len);
                for _ in 0..len {
                    out.push(read_word_list_meta_v2(r)?);
                }
                Ok(out)
            },
        )
        .await
}

pub async fn get_word_list_word_meta_v3(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
) -> Result<Vec<WordListWordMetaV2>, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_word_list_word_meta_v3",
            ctx,
            Some(access_token),
            true,
            2,
            |w| w.write_i32_field(1, book_id),
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut out = Vec::with_capacity(len);
                for _ in 0..len {
                    out.push(read_word_list_meta_v2(r)?);
                }
                Ok(out)
            },
        )
        .await
}

pub async fn get_media_by_topic_ids(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    topic_ids: &[i32],
) -> Result<Vec<WordMedia>, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_media_by_topic_ids",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_list_field(1, CompactType::I32, topic_ids, |w, id| w.write_i32(*id));
            },
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut out = Vec::with_capacity(len);
                for _ in 0..len {
                    out.push(read_word_media(r)?);
                }
                Ok(out)
            },
        )
        .await
}

pub async fn get_word_root(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    topic_id: i32,
) -> Result<WordRootRes, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_word_root",
            ctx,
            Some(access_token),
            true,
            2,
            |w| w.write_i32_field(1, topic_id),
            |r, _| {
                let mut out = WordRootRes::default();
                // Verified from DEX: WordRootRes skips field IDs 2 and 3 (1: roots, 4: word_pack_list)
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            let mut entry = WordRootEntry::default();
                            r.read_struct(|r, rf| match rf.field_id {
                                1 if rf.field_type == CompactType::Binary => {
                                    entry.root = r.read_string()?;
                                    Ok(())
                                }
                                2 if rf.field_type == CompactType::Binary => {
                                    entry.explain = r.read_string()?;
                                    Ok(())
                                }
                                3 if rf.field_type == CompactType::List => {
                                    let (et, wlen) = r.read_list_begin()?;
                                    for _ in 0..wlen {
                                        if et == CompactType::Binary {
                                            entry.words.push(r.read_string()?);
                                        } else {
                                            r.skip(et)?;
                                        }
                                    }
                                    Ok(())
                                }
                                _ => r.skip(rf.field_type),
                            })?;
                            out.roots.push(entry);
                        }
                        Ok(())
                    }
                    4 if f.field_type == CompactType::List => {
                        let (et, len) = r.read_list_begin()?;
                        out.word_pack_count = len;
                        for _ in 0..len {
                            r.skip(et)?;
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

pub async fn get_exam_freq_config(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<Vec<ExamFreqConfig>, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_exam_freq_config",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut out = Vec::with_capacity(len);
                for _ in 0..len {
                    out.push(read_exam_freq_config(r)?);
                }
                Ok(out)
            },
        )
        .await
}

pub async fn get_real_exam_stat(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
    topic_id: i32,
) -> Result<BookConfig, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_real_exam_stat",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_i32_field(1, book_id);
                w.write_i32_field(2, topic_id);
            },
            |r, _| {
                let mut cfg = BookConfig::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I32 => {
                        cfg.book_id = r.read_i32()?;
                        Ok(())
                    }
                    2 if f.field_type == CompactType::Struct => {
                        cfg.exam_freq = Some(read_exam_freq_config(r)?);
                        Ok(())
                    }
                    3 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            cfg.regions.push(r.read_string()?);
                        }
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(cfg)
            },
        )
        .await
}

pub async fn get_mean_exam_page(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    chn_mean_id: i64,
    exam_id: i32,
    page: i32,
    page_size: i32,
    section: &str,
    region: &str,
) -> Result<MeanExamPage, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_mean_exam_page",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_i64_field(1, chn_mean_id);
                w.write_i32_field(2, exam_id);
                w.write_i32_field(3, page);
                w.write_i32_field(4, page_size);
                w.write_string_field(5, section);
                w.write_string_field(6, region);
            },
            |r, _| {
                let mut out = MeanExamPage::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I32 => {
                        out.count = r.read_i32()?;
                        Ok(())
                    }
                    2 if f.field_type == CompactType::I32 => {
                        out.recent = r.read_i32()?;
                        Ok(())
                    }
                    3 if f.field_type == CompactType::Binary => {
                        out.top_section = r.read_string()?;
                        Ok(())
                    }
                    4 if f.field_type == CompactType::I32 => {
                        out.top_section_percent = r.read_i32()?;
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(out)
            },
        )
        .await
}

pub async fn get_hardreview_words(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
    limit: i32,
) -> Result<Vec<HardReviewWordItem>, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_hardreview_words",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_struct_field(1, |w| {
                    w.write_i32_field(1, book_id);
                    w.write_i32_field(2, limit);
                });
            },
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut out = Vec::with_capacity(len);
                for _ in 0..len {
                    let mut item = HardReviewWordItem::default();
                    r.read_struct(|r, f| match f.field_id {
                        1 if f.field_type == CompactType::I32 => {
                            item.topic_id = r.read_i32()?;
                            Ok(())
                        }
                        2 if f.field_type == CompactType::Double => {
                            item.score = r.read_double()?;
                            Ok(())
                        }
                        _ => r.skip(f.field_type),
                    })?;
                    out.push(item);
                }
                Ok(out)
            },
        )
        .await
}

pub async fn get_word_radio_topics(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i64,
    page_size: i32,
    page: i32,
) -> Result<WordRadioTopicPage, RpcError> {
    client
        .call(
            RESOURCE_RPC_PATH,
            "get_word_radio_topics",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_struct_field(1, |w| {
                    w.write_i64_field(1, book_id);
                    w.write_i32_field(2, page_size);
                    w.write_i32_field(3, page);
                });
            },
            |r, _| {
                let mut res = WordRadioTopicPage::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I64 => {
                        res.total = r.read_i64()?;
                        Ok(())
                    }
                    2 if f.field_type == CompactType::I32 => {
                        res.page = r.read_i32()?;
                        Ok(())
                    }
                    3 if f.field_type == CompactType::I32 => {
                        res.page_size = r.read_i32()?;
                        Ok(())
                    }
                    4 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            let mut t = WordRadioTopic::default();
                            r.read_struct(|r, tf| match tf.field_id {
                                1 if tf.field_type == CompactType::I64 => { t.book_id = r.read_i64()?; Ok(()) }
                                2 if tf.field_type == CompactType::I64 => { t.topic_id = r.read_i64()?; Ok(()) }
                                3 if tf.field_type == CompactType::Binary => { t.topic = r.read_string()?; Ok(()) }
                                4 if tf.field_type == CompactType::Binary => { t.book_name = r.read_string()?; Ok(()) }
                                5 if tf.field_type == CompactType::Binary => { t.word_audio = r.read_string()?; Ok(()) }
                                6 if tf.field_type == CompactType::Binary => { t.meaning_audio = r.read_string()?; Ok(()) }
                                7 if tf.field_type == CompactType::Binary => { t.slow_read_audio = r.read_string()?; Ok(()) }
                                8 if tf.field_type == CompactType::Binary => { t.spelling_audio = r.read_string()?; Ok(()) }
                                9 if tf.field_type == CompactType::Binary => { t.root_affix_audio = r.read_string()?; Ok(()) }
                                10 if tf.field_type == CompactType::Binary => { t.exam_focus_audio = r.read_string()?; Ok(()) }
                                11 if tf.field_type == CompactType::Binary => { t.context_audio = r.read_string()?; Ok(()) }
                                12 if tf.field_type == CompactType::Binary => { t.phrase_audio = r.read_string()?; Ok(()) }
                                13 if tf.field_type == CompactType::Binary => { t.recall_audio = r.read_string()?; Ok(()) }
                                _ => r.skip(tf.field_type),
                            })?;
                            res.items.push(t);
                        }
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(res)
            },
        )
        .await
}

pub async fn get_user_entitlement_infos(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<UserEntitlementInfos, RpcError> {
    client
        .call(
            STRATEGY_RPC_PATH,
            "get_user_entitlement_infos",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| {
                let mut out = UserEntitlementInfos::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::Struct => {
                        out.member_info = Some(read_user_entitlement(r)?);
                        Ok(())
                    }
                    2 if f.field_type == CompactType::Struct => {
                        out.word_energy_info = Some(read_user_entitlement(r)?);
                        Ok(())
                    }
                    3 if f.field_type == CompactType::Struct => {
                        out.sentence_energy_info = Some(read_user_entitlement(r)?);
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(out)
            },
        )
        .await
}

pub async fn query_card_point_free_count(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    scene_keys: &[String],
) -> Result<Vec<CardPointFreeQuotaResult>, RpcError> {
    client
        .call(
            STRATEGY_RPC_PATH,
            "query_card_point_free_count",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                // TField(1): req (CardPointFreeQuotaBatchReq { 1: scene_keys: list<string> })
                w.write_struct_field(1, |w| {
                    w.write_list_field(1, CompactType::Binary, scene_keys, |w, key| {
                        w.write_string(key);
                    });
                });
            },
            |r, _| {
                let mut quotas = Vec::new();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            let mut item = CardPointFreeQuotaResult::default();
                            r.read_struct(|r, qf| match qf.field_id {
                                1 if qf.field_type == CompactType::Binary => {
                                    item.scene_key = r.read_string()?;
                                    Ok(())
                                }
                                2 if qf.field_type == CompactType::I32 => {
                                    item.total_count = r.read_i32()?;
                                    Ok(())
                                }
                                3 if qf.field_type == CompactType::I32 => {
                                    item.remaining_count = r.read_i32()?;
                                    Ok(())
                                }
                                4 if qf.field_type == CompactType::I64 => {
                                    item.window_start_time = r.read_i64()?;
                                    Ok(())
                                }
                                5 if qf.field_type == CompactType::I64 => {
                                    item.refresh_time = r.read_i64()?;
                                    Ok(())
                                }
                                _ => r.skip(qf.field_type),
                            })?;
                            quotas.push(item);
                        }
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(quotas)
            },
        )
        .await
}

pub async fn consume_card_point_free_count(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    scene_key: &str,
) -> Result<CardPointFreeConsumeResult, RpcError> {
    client
        .call(
            STRATEGY_RPC_PATH,
            "consume_card_point_free_count",
            ctx,
            Some(access_token),
            true,
            1, // write RPC: deducts official free quota
            |w| {
                w.write_string_field(1, scene_key);
            },
            |r, _| {
                let mut res = CardPointFreeConsumeResult::default();
                r.read_struct(|r, f| match f.field_id {
                    1 => { res.success = r.read_bool()?; Ok(()) }
                    2 if f.field_type == CompactType::Binary => { res.scene_key = r.read_string()?; Ok(()) }
                    3 if f.field_type == CompactType::I32 => { res.total_count = r.read_i32()?; Ok(()) }
                    4 if f.field_type == CompactType::I32 => { res.remaining_count = r.read_i32()?; Ok(()) }
                    5 if f.field_type == CompactType::I64 => { res.window_start_time = r.read_i64()?; Ok(()) }
                    6 if f.field_type == CompactType::I64 => { res.refresh_time = r.read_i64()?; Ok(()) }
                    7 if f.field_type == CompactType::Binary => { res.failure_reason = r.read_string()?; Ok(()) }
                    _ => r.skip(f.field_type),
                })?;
                Ok(res)
            },
        )
        .await
}

/// Downloads a `.zpk` package on demand from official CDN mirrors into a bounded local cache,
/// parses the `ZPAK` archive, and extracts `meta.json` + media files as data URIs for WebView rendering.
pub async fn fetch_and_unpack_zpk(
    topic_id: i32,
    zpk_uri: &str,
) -> Result<UnpackedZpkPayload, String> {
    let urls = resolve_cdn_urls(zpk_uri);
    if urls.is_empty() {
        return Err("empty zpk_uri".to_string());
    }

    let cache_dir = zpk_cache_dir();
    let _ = fs::create_dir_all(&cache_dir);
    let safe_key = format!(
        "topic_{}_{}.zpk",
        topic_id,
        hex::encode(&sha2_digest(zpk_uri.as_bytes())[..8])
    );
    let cache_path = cache_dir.join(&safe_key);

    let bytes = if cache_path.exists() {
        fs::read(&cache_path).map_err(|e| format!("cache read error: {e}"))?
    } else {
        let http = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(20))
            .build()
            .map_err(|e| format!("http init error: {e}"))?;
        let mut downloaded: Option<Vec<u8>> = None;
        let mut last_err = String::new();
        for url in &urls {
            match http.get(url).send().await {
                Ok(resp) if resp.status().is_success() => match resp.bytes().await {
                    Ok(b) => {
                        downloaded = Some(b.to_vec());
                        break;
                    }
                    Err(e) => last_err = e.to_string(),
                },
                Ok(resp) => last_err = format!("HTTP {}", resp.status()),
                Err(e) => last_err = e.to_string(),
            }
        }
        let data = downloaded.ok_or_else(|| format!("failed to fetch zpk: {last_err}"))?;
        let _ = fs::write(&cache_path, &data);
        prune_zpk_cache(&cache_dir, 64);
        data
    };

    let archive = ZpkArchive::parse(&bytes).map_err(|e| format!("zpk parse error: {e}"))?;
    let files = archive.list_files();
    let mut meta_json = None;
    let mut data_uris = HashMap::new();

    for name in &files {
        if let Ok(raw) = archive.read_file(name) {
            let lower = name.to_ascii_lowercase();
            if lower.ends_with(".json") && meta_json.is_none() {
                if let Ok(text) = String::from_utf8(raw.clone()) {
                    meta_json = Some(text);
                }
            }
            if let Some(mime) = media_mime_for_name(&lower) {
                let b64 = base64::engine::general_purpose::STANDARD.encode(&raw);
                data_uris.insert(name.clone(), format!("data:{mime};base64,{b64}"));
            }
        }
    }

    Ok(UnpackedZpkPayload {
        topic_id,
        files,
        meta_json,
        data_uris,
    })
}

pub fn resolve_cdn_urls(uri: &str) -> Vec<String> {
    let trimmed = uri.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
        return vec![trimmed.to_string()];
    }
    let normalized = if trimmed.starts_with('/') {
        trimmed.to_string()
    } else {
        format!("/{trimmed}")
    };
    CDN_HOSTS
        .iter()
        .map(|host| format!("{host}{normalized}"))
        .collect()
}

fn zpk_cache_dir() -> PathBuf {
    app_cache_dir().join("zpk")
}

fn sha2_digest(input: &[u8]) -> [u8; 32] {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    hasher.update(input);
    hasher.finalize().into()
}

fn prune_zpk_cache(dir: &PathBuf, max_files: usize) {
    let Ok(rd) = fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<(PathBuf, std::time::SystemTime)> = rd
        .flatten()
        .filter_map(|e| {
            let meta = e.metadata().ok()?;
            let modified = meta.modified().unwrap_or(std::time::UNIX_EPOCH);
            Some((e.path(), modified))
        })
        .collect();
    if entries.len() <= max_files {
        return;
    }
    entries.sort_by_key(|(_, m)| *m);
    let to_remove = entries.len() - max_files;
    for (path, _) in entries.into_iter().take(to_remove) {
        let _ = fs::remove_file(path);
    }
}

fn media_mime_for_name(lower: &str) -> Option<&'static str> {
    if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Some("image/jpeg")
    } else if lower.ends_with(".png") {
        Some("image/png")
    } else if lower.ends_with(".webp") {
        Some("image/webp")
    } else if lower.ends_with(".mp3") {
        Some("audio/mpeg")
    } else if lower.ends_with(".m4a") || lower.ends_with(".aac") {
        Some("audio/mp4")
    } else if lower.ends_with(".ogg") {
        Some("audio/ogg")
    } else {
        None
    }
}

fn write_topic_key(w: &mut crate::thrift::compact::CompactWriter, k: &TopicKey) {
    w.write_i32_field(1, k.topic_id);
    w.write_i32_field(2, k.word_level_id);
    w.write_i32_field(3, k.tag_id);
}

fn read_topic_key(r: &mut CompactReader<'_>) -> Result<TopicKey, CompactError> {
    let mut k = TopicKey::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::I32 => { k.topic_id = r.read_i32()?; Ok(()) }
        2 if f.field_type == CompactType::I32 => { k.word_level_id = r.read_i32()?; Ok(()) }
        3 if f.field_type == CompactType::I32 => { k.tag_id = r.read_i32()?; Ok(()) }
        _ => r.skip(f.field_type),
    })?;
    Ok(k)
}

fn read_zpk_info(r: &mut CompactReader<'_>) -> Result<ZpkInfo, CompactError> {
    let mut z = ZpkInfo::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::Struct => { z.topic_key = read_topic_key(r)?; Ok(()) }
        2 if f.field_type == CompactType::Binary => { z.zpk_uri = r.read_string()?; Ok(()) }
        3 if f.field_type == CompactType::Binary => { z.zpk_md5 = r.read_string()?; Ok(()) }
        4 if f.field_type == CompactType::I64 => { z.zpk_size = r.read_i64()?; Ok(()) }
        5 if f.field_type == CompactType::I32 => { z.zpk_version = r.read_i32()?; Ok(()) }
        _ => r.skip(f.field_type),
    })?;
    Ok(z)
}

fn read_word_list_meta_v2(r: &mut CompactReader<'_>) -> Result<WordListWordMetaV2, CompactError> {
    let mut m = WordListWordMetaV2::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::Struct => { m.topic_key = read_topic_key(r)?; Ok(()) }
        2 if f.field_type == CompactType::Binary => { m.word = r.read_string()?; Ok(()) }
        3 if f.field_type == CompactType::Binary => { m.mean_cn = r.read_string()?; Ok(()) }
        4 if f.field_type == CompactType::Binary => { m.accent_usa_audio_uri = r.read_string()?; Ok(()) }
        _ => r.skip(f.field_type),
    })?;
    Ok(m)
}

fn read_mean_info(r: &mut CompactReader<'_>) -> Result<MeanInfo, CompactError> {
    let mut m = MeanInfo::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::I64 => { m.id = r.read_i64()?; Ok(()) }
        2 if f.field_type == CompactType::I32 => { m.topic_id = r.read_i32()?; Ok(()) }
        3 if f.field_type == CompactType::Binary => { m.mean_type = r.read_string()?; Ok(()) }
        4 if f.field_type == CompactType::Binary => { m.mean = r.read_string()?; Ok(()) }
        _ => r.skip(f.field_type),
    })?;
    Ok(m)
}

fn read_sentence_info(r: &mut CompactReader<'_>) -> Result<SentenceInfo, CompactError> {
    let mut s = SentenceInfo::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::I64 => { s.id = r.read_i64()?; Ok(()) }
        2 if f.field_type == CompactType::I32 => { s.topic_id = r.read_i32()?; Ok(()) }
        3 if f.field_type == CompactType::I64 => { s.chn_mean_id = r.read_i64()?; Ok(()) }
        4 if f.field_type == CompactType::Binary => { s.sentence = r.read_string()?; Ok(()) }
        5 if f.field_type == CompactType::Binary => { s.sentence_trans = r.read_string()?; Ok(()) }
        6 if f.field_type == CompactType::Binary => { s.highlight_phrase = r.read_string()?; Ok(()) }
        7 if f.field_type == CompactType::Binary => { s.img_uri = r.read_string()?; Ok(()) }
        8 if f.field_type == CompactType::Binary => { s.audio_uri = r.read_string()?; Ok(()) }
        _ => r.skip(f.field_type),
    })?;
    Ok(s)
}

fn read_word_dict_v2(r: &mut CompactReader<'_>) -> Result<WordDictV2, CompactError> {
    let mut d = WordDictV2::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::Struct => {
            let mut b = WordBasicInfo::default();
            r.read_struct(|r, bf| match bf.field_id {
                1 if bf.field_type == CompactType::I32 => { b.topic_id = r.read_i32()?; Ok(()) }
                2 if bf.field_type == CompactType::Binary => { b.word = r.read_string()?; Ok(()) }
                3 if bf.field_type == CompactType::Binary => { b.accent_usa = r.read_string()?; Ok(()) }
                4 if bf.field_type == CompactType::Binary => { b.accent_uk = r.read_string()?; Ok(()) }
                5 if bf.field_type == CompactType::Binary => { b.accent_usa_audio_uri = r.read_string()?; Ok(()) }
                6 if bf.field_type == CompactType::Binary => { b.accent_uk_audio_uri = r.read_string()?; Ok(()) }
                7 if bf.field_type == CompactType::Binary => { b.deformation_img_uri = r.read_string()?; Ok(()) }
                8 if bf.field_type == CompactType::Binary => { b.etyma = r.read_string()?; Ok(()) }
                _ => r.skip(bf.field_type),
            })?;
            d.word_basic_info = Some(b);
            Ok(())
        }
        2 if f.field_type == CompactType::List => {
            let (_, len) = r.read_list_begin()?;
            for _ in 0..len { d.chn_means.push(read_mean_info(r)?); }
            Ok(())
        }
        3 if f.field_type == CompactType::List => {
            let (_, len) = r.read_list_begin()?;
            for _ in 0..len { d.en_means.push(read_mean_info(r)?); }
            Ok(())
        }
        4 if f.field_type == CompactType::List => {
            let (_, len) = r.read_list_begin()?;
            for _ in 0..len { d.sentences.push(read_sentence_info(r)?); }
            Ok(())
        }
        _ => r.skip(f.field_type),
    })?;
    Ok(d)
}

fn read_word_media(r: &mut CompactReader<'_>) -> Result<WordMedia, CompactError> {
    let mut m = WordMedia::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::I32 => { m.topic_id = r.read_i32()?; Ok(()) }
        2 if f.field_type == CompactType::Binary => { m.m4a_audio_path = r.read_string()?; Ok(()) }
        3 if f.field_type == CompactType::Binary => { m.amr_audio_path = r.read_string()?; Ok(()) }
        4 if f.field_type == CompactType::Binary => { m.tv_path = r.read_string()?; Ok(()) }
        5 if f.field_type == CompactType::Binary => { m.tv_snapshot_path = r.read_string()?; Ok(()) }
        6 if f.field_type == CompactType::Binary => { m.word = r.read_string()?; Ok(()) }
        7 if f.field_type == CompactType::Binary => { m.word_mean_cn = r.read_string()?; Ok(()) }
        8 if f.field_type == CompactType::Binary => { m.word_type = r.read_string()?; Ok(()) }
        9 if f.field_type == CompactType::Binary => { m.word_sentence = r.read_string()?; Ok(()) }
        10 if f.field_type == CompactType::I64 => { m.fm_updated_at = r.read_i64()?; Ok(()) }
        11 if f.field_type == CompactType::I64 => { m.tv_updated_at = r.read_i64()?; Ok(()) }
        12 if f.field_type == CompactType::I64 => { m.poster_updated_at = r.read_i64()?; Ok(()) }
        13 if f.field_type == CompactType::Binary => { m.poster_zpk = r.read_string()?; Ok(()) }
        _ => r.skip(f.field_type),
    })?;
    Ok(m)
}

fn read_exam_freq_config(r: &mut CompactReader<'_>) -> Result<ExamFreqConfig, CompactError> {
    let mut c = ExamFreqConfig::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::I32 => { c.exam_id = r.read_i32()?; Ok(()) }
        2 if f.field_type == CompactType::Binary => { c.exam_name = r.read_string()?; Ok(()) }
        3 if f.field_type == CompactType::Binary => { c.freq_prefix = r.read_string()?; Ok(()) }
        _ => r.skip(f.field_type),
    })?;
    Ok(c)
}

fn read_user_entitlement(r: &mut CompactReader<'_>) -> Result<UserEntitlement, CompactError> {
    let mut e = UserEntitlement::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::Binary => { e.entitlement_key = r.read_string()?; Ok(()) }
        2 if f.field_type == CompactType::I64 => { e.expire_time = r.read_i64()?; Ok(()) }
        3 if f.field_type == CompactType::I32 => { e.max_value = r.read_i32()?; Ok(()) }
        4 if f.field_type == CompactType::I32 => { e.current_value = r.read_i32()?; Ok(()) }
        5 if f.field_type == CompactType::I64 => { e.next_recovery_time = r.read_i64()?; Ok(()) }
        6 if f.field_type == CompactType::I32 => { e.next_recovery_amount = r.read_i32()?; Ok(()) }
        7 if f.field_type == CompactType::I32 => { e.recovery_interval = r.read_i32()?; Ok(()) }
        8 if f.field_type == CompactType::I32 => { e.member_type = r.read_i32()?; Ok(()) }
        _ => r.skip(f.field_type),
    })?;
    Ok(e)
}
