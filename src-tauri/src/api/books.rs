//! Wordbooks, bookshelf, learning plans & word-list status RPCs (`UserStudyApiService` `/rpc/user_study`).

use crate::thrift::compact::{CompactError, CompactReader, CompactType};
use crate::thrift::cookies::ClientContext;
use crate::thrift::http::{RpcError, ThriftHttpClient};
use serde::{Deserialize, Serialize};

pub const RPC_PATH: &str = "/rpc/user_study";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserBookBasicInfo {
    pub id: i32,
    pub name: String,
    pub total_words_count: i32,
    pub is_word_course: bool,
    pub group_count: i32,
    pub book_flag: i32,
    pub img: String,
    pub desc: String,
    pub sku_id: i32,
    pub video: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserSubCategory {
    pub sub_name: String,
    pub book_ids: Vec<i32>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserBookCategory {
    pub category_name: String,
    pub sub_categories: Vec<UserSubCategory>,
    pub tag_name: String,
    pub cate_id: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookLevelInfo {
    pub role_id: i32,
    pub cate_ids: Vec<String>,
    pub next_cates: Vec<String>,
    pub cate_name: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserBookListInfo {
    pub books_info: Vec<UserBookBasicInfo>,
    pub categories_info: Vec<UserBookCategory>,
    pub levels_info: Vec<BookLevelInfo>,
    pub all_tops: Vec<BookLevelInfo>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectBookPlanInfo {
    pub book_id: i32,
    pub learned_words_count: i32,
    pub group_id: i32,
    pub daily_plan_count: i32,
    pub review_plan_count: i32,
    pub mastered: i32,
    pub book_group: i32,
    pub count_per_round: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserSelectedBookInfo {
    pub book_id: i32,
    pub selected_end_time: i64,
    pub learned_words_count: i32,
    pub last_touch_at: i64,
    pub roadmap_version: i64,
    pub word_fm_updated_at: i64,
    pub group_id: i32,
    pub daily_plan_count: i32,
    pub poster_updated_at: i64,
    pub need_merge_count: i32,
    pub review_plan_count: i32,
    pub mode_switch_url: String,
    pub game_mode: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordListItem {
    pub topic_id: i32,
    pub mastered: i32,
    pub modify_time: i64,
    pub cut: bool,
    pub next_review_day: i32,
    pub status: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserPlansBundle {
    pub active_book_ids: Vec<i32>,
    pub active_updated_at: i64,
}

pub async fn get_all_books_basic_info_v3(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<UserBookListInfo, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_all_books_basic_info_v3",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| read_book_list_info(r),
        )
        .await
}

pub async fn get_book_description(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
) -> Result<String, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_book_description",
            ctx,
            Some(access_token),
            true,
            2,
            |w| w.write_i32_field(1, book_id),
            |r, _| r.read_string(),
        )
        .await
}

pub async fn get_all_selected_book_plan_info(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<Vec<SelectBookPlanInfo>, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_all_selected_book_plan_info",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut list = Vec::with_capacity(len);
                for _ in 0..len {
                    let mut p = SelectBookPlanInfo::default();
                    r.read_struct(|r, f| match f.field_id {
                        1 if f.field_type == CompactType::I32 => { p.book_id = r.read_i32()?; Ok(()) }
                        2 if f.field_type == CompactType::I32 => { p.learned_words_count = r.read_i32()?; Ok(()) }
                        3 if f.field_type == CompactType::I32 => { p.group_id = r.read_i32()?; Ok(()) }
                        4 if f.field_type == CompactType::I32 => { p.daily_plan_count = r.read_i32()?; Ok(()) }
                        5 if f.field_type == CompactType::I32 => { p.review_plan_count = r.read_i32()?; Ok(()) }
                        6 if f.field_type == CompactType::I32 => { p.mastered = r.read_i32()?; Ok(()) }
                        7 if f.field_type == CompactType::I32 => { p.book_group = r.read_i32()?; Ok(()) }
                        8 if f.field_type == CompactType::I32 => { p.count_per_round = r.read_i32()?; Ok(()) }
                        _ => r.skip(f.field_type),
                    })?;
                    list.push(p);
                }
                Ok(list)
            },
        )
        .await
}

pub async fn get_user_plans_bundle(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<UserPlansBundle, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_user_plans_bundle",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| {
                let mut b = UserPlansBundle::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            b.active_book_ids.push(r.read_i32()?);
                        }
                        Ok(())
                    }
                    2 if f.field_type == CompactType::I64 => {
                        b.active_updated_at = r.read_i64()?;
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(b)
            },
        )
        .await
}

pub async fn select_book(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
    daily_plan_count: i32,
    review_plan_count: i32,
    mode: i32,
    group_count: i32,
) -> Result<UserSelectedBookInfo, RpcError> {
    client
        .call(
            RPC_PATH,
            "select_book",
            ctx,
            Some(access_token),
            true,
            1, // write RPC: do not blindly retry on ambiguous response
            |w| {
                w.write_i32_field(1, book_id);
                w.write_i32_field(2, daily_plan_count);
                w.write_i32_field(3, review_plan_count);
                w.write_i32_field(4, mode);
                w.write_i32_field(5, group_count);
            },
            |r, _| {
                let mut info = UserSelectedBookInfo::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::I32 => { info.book_id = r.read_i32()?; Ok(()) }
                    2 if f.field_type == CompactType::I64 => { info.selected_end_time = r.read_i64()?; Ok(()) }
                    3 if f.field_type == CompactType::I32 => { info.learned_words_count = r.read_i32()?; Ok(()) }
                    4 if f.field_type == CompactType::I64 => { info.last_touch_at = r.read_i64()?; Ok(()) }
                    5 if f.field_type == CompactType::I64 => { info.roadmap_version = r.read_i64()?; Ok(()) }
                    6 if f.field_type == CompactType::I64 => { info.word_fm_updated_at = r.read_i64()?; Ok(()) }
                    7 if f.field_type == CompactType::I32 => { info.group_id = r.read_i32()?; Ok(()) }
                    8 if f.field_type == CompactType::I32 => { info.daily_plan_count = r.read_i32()?; Ok(()) }
                    9 if f.field_type == CompactType::I64 => { info.poster_updated_at = r.read_i64()?; Ok(()) }
                    10 if f.field_type == CompactType::I32 => { info.need_merge_count = r.read_i32()?; Ok(()) }
                    11 if f.field_type == CompactType::I32 => { info.review_plan_count = r.read_i32()?; Ok(()) }
                    13 if f.field_type == CompactType::Binary => { info.mode_switch_url = r.read_string()?; Ok(()) }
                    14 if f.field_type == CompactType::I32 => { info.game_mode = r.read_i32()?; Ok(()) }
                    _ => r.skip(f.field_type),
                })?;
                Ok(info)
            },
        )
        .await
}

pub async fn set_active_plans(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_ids: &[i32],
) -> Result<Vec<i32>, RpcError> {
    client
        .call(
            RPC_PATH,
            "set_active_plans",
            ctx,
            Some(access_token),
            true,
            1,
            |w| {
                w.write_list_field(1, CompactType::I32, book_ids, |w, id| w.write_i32(*id));
            },
            |r, _| {
                let mut out = Vec::new();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::List => {
                        let (_, len) = r.read_list_begin()?;
                        for _ in 0..len {
                            out.push(r.read_i32()?);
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

pub async fn get_word_list_status(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
) -> Result<Vec<WordListItem>, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_word_list_status",
            ctx,
            Some(access_token),
            true,
            2,
            |w| w.write_i32_field(1, book_id),
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut items = Vec::with_capacity(len);
                for _ in 0..len {
                    let mut it = WordListItem::default();
                    r.read_struct(|r, f| match f.field_id {
                        1 if f.field_type == CompactType::I32 => { it.topic_id = r.read_i32()?; Ok(()) }
                        2 if f.field_type == CompactType::I32 => { it.mastered = r.read_i32()?; Ok(()) }
                        3 if f.field_type == CompactType::I64 => { it.modify_time = r.read_i64()?; Ok(()) }
                        4 => { it.cut = r.read_bool()?; Ok(()) }
                        5 if f.field_type == CompactType::I32 => { it.next_review_day = r.read_i32()?; Ok(()) }
                        6 if f.field_type == CompactType::I32 => { it.status = r.read_i32()?; Ok(()) }
                        _ => r.skip(f.field_type),
                    })?;
                    items.push(it);
                }
                Ok(items)
            },
        )
        .await
}

pub async fn cut_word_list(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
    topic_ids: &[i32],
) -> Result<(), RpcError> {
    client
        .call_void(
            RPC_PATH,
            "cut_word_list",
            ctx,
            Some(access_token),
            true,
            1,
            |w| {
                w.write_i32_field(1, book_id);
                w.write_list_field(2, CompactType::I32, topic_ids, |w, id| w.write_i32(*id));
            },
        )
        .await
}

pub async fn cancel_cut_word_list(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
    topic_ids: &[i32],
) -> Result<(), RpcError> {
    client
        .call_void(
            RPC_PATH,
            "cancel_cut_word_list",
            ctx,
            Some(access_token),
            true,
            1,
            |w| {
                w.write_i32_field(1, book_id);
                w.write_list_field(2, CompactType::I32, topic_ids, |w, id| w.write_i32(*id));
            },
        )
        .await
}

pub async fn relearn_word_list(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
    book_id: i32,
    topic_ids: &[i32],
) -> Result<(), RpcError> {
    client
        .call_void(
            RPC_PATH,
            "relearn_word_list",
            ctx,
            Some(access_token),
            true,
            1,
            |w| {
                w.write_i32_field(1, book_id);
                w.write_list_field(2, CompactType::I32, topic_ids, |w, id| w.write_i32(*id));
            },
        )
        .await
}

fn read_book_list_info(r: &mut CompactReader<'_>) -> Result<UserBookListInfo, CompactError> {
    let mut info = UserBookListInfo::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::List => {
            let (_, len) = r.read_list_begin()?;
            for _ in 0..len {
                let mut b = UserBookBasicInfo::default();
                r.read_struct(|r, bf| match bf.field_id {
                    1 if bf.field_type == CompactType::I32 => { b.id = r.read_i32()?; Ok(()) }
                    2 if bf.field_type == CompactType::Binary => { b.name = r.read_string()?; Ok(()) }
                    3 if bf.field_type == CompactType::I32 => { b.total_words_count = r.read_i32()?; Ok(()) }
                    4 => { b.is_word_course = r.read_bool()?; Ok(()) }
                    5 if bf.field_type == CompactType::I32 => { b.group_count = r.read_i32()?; Ok(()) }
                    6 if bf.field_type == CompactType::I32 => { b.book_flag = r.read_i32()?; Ok(()) }
                    7 if bf.field_type == CompactType::Binary => { b.img = r.read_string()?; Ok(()) }
                    8 if bf.field_type == CompactType::Binary => { b.desc = r.read_string()?; Ok(()) }
                    9 if bf.field_type == CompactType::I32 => { b.sku_id = r.read_i32()?; Ok(()) }
                    10 if bf.field_type == CompactType::Binary => { b.video = r.read_string()?; Ok(()) }
                    _ => r.skip(bf.field_type),
                })?;
                info.books_info.push(b);
            }
            Ok(())
        }
        2 if f.field_type == CompactType::List => {
            let (_, len) = r.read_list_begin()?;
            for _ in 0..len {
                let mut c = UserBookCategory::default();
                r.read_struct(|r, cf| match cf.field_id {
                    1 if cf.field_type == CompactType::Binary => { c.category_name = r.read_string()?; Ok(()) }
                    2 if cf.field_type == CompactType::List => {
                        let (_, slen) = r.read_list_begin()?;
                        for _ in 0..slen {
                            let mut sc = UserSubCategory::default();
                            r.read_struct(|r, sf| match sf.field_id {
                                1 if sf.field_type == CompactType::Binary => { sc.sub_name = r.read_string()?; Ok(()) }
                                2 if sf.field_type == CompactType::List => {
                                    let (_, blen) = r.read_list_begin()?;
                                    for _ in 0..blen {
                                        sc.book_ids.push(r.read_i32()?);
                                    }
                                    Ok(())
                                }
                                _ => r.skip(sf.field_type),
                            })?;
                            c.sub_categories.push(sc);
                        }
                        Ok(())
                    }
                    3 if cf.field_type == CompactType::Binary => { c.tag_name = r.read_string()?; Ok(()) }
                    4 if cf.field_type == CompactType::Binary => { c.cate_id = r.read_string()?; Ok(()) }
                    _ => r.skip(cf.field_type),
                })?;
                info.categories_info.push(c);
            }
            Ok(())
        }
        3 if f.field_type == CompactType::List => {
            info.levels_info = read_book_levels(r)?;
            Ok(())
        }
        4 if f.field_type == CompactType::List => {
            info.all_tops = read_book_levels(r)?;
            Ok(())
        }
        _ => r.skip(f.field_type),
    })?;
    Ok(info)
}

fn read_book_levels(r: &mut CompactReader<'_>) -> Result<Vec<BookLevelInfo>, CompactError> {
    let (_, len) = r.read_list_begin()?;
    let mut out = Vec::with_capacity(len);
    for _ in 0..len {
        let mut l = BookLevelInfo::default();
        r.read_struct(|r, f| match f.field_id {
            1 if f.field_type == CompactType::I32 => { l.role_id = r.read_i32()?; Ok(()) }
            2 if f.field_type == CompactType::List => {
                let (_, cl) = r.read_list_begin()?;
                for _ in 0..cl { l.cate_ids.push(r.read_string()?); }
                Ok(())
            }
            3 if f.field_type == CompactType::List => {
                let (_, cl) = r.read_list_begin()?;
                for _ in 0..cl { l.next_cates.push(r.read_string()?); }
                Ok(())
            }
            4 if f.field_type == CompactType::Binary => { l.cate_name = r.read_string()?; Ok(()) }
            _ => r.skip(f.field_type),
        })?;
        out.push(l);
    }
    Ok(out)
}
