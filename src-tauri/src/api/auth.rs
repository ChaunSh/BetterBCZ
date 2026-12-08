//! `UnifiedUserService` (`/rpc/unified_user_service`) Thrift RPC client.

use crate::thrift::compact::{CompactError, CompactReader, CompactType};
use crate::thrift::cookies::ClientContext;
use crate::thrift::http::{RpcError, ThriftHttpClient};
use serde::{Deserialize, Serialize};

pub const RPC_PATH: &str = "/rpc/unified_user_service";
pub const SMS_VERIFY_LOGIN_OR_REG: i32 = 5;
pub const SMS_VERIFY_SECURITY: i32 = 6;
pub const SMS_VERIFY_NEW_BINDING: i32 = 7;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoleInfo {
    pub role_up: i32,
    pub grade: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserLoginResult {
    pub access_token: String,
    pub is_new_user: i32,
    pub email: String,
    pub public_key: String,
    pub last_device: String,
    pub unique_id: i64,
    pub phone: String,
    pub force_bind_phone: i32,
    pub role_new: i32,
    pub role: Option<RoleInfo>,
    pub game_mode: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccessTokenCheckResult {
    pub access_token: String,
    pub last_device: String,
    pub is_new_user: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserProfile {
    pub nickname: String,
    pub gender_id: i32,
    pub avatar: String,
    pub unique_id: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserBindInfo {
    pub provider: String,
    pub openid: String,
    pub unionid: String,
    pub nickname: String,
}

pub async fn send_sms_verify_code(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    phone: &str,
    verify_type: i32,
) -> Result<(), RpcError> {
    client
        .call_void(
            RPC_PATH,
            "send_sms_verify_code",
            ctx,
            None,
            false,
            2,
            |w| {
                w.write_string_field(1, phone);
                w.write_i32_field(2, verify_type);
            },
        )
        .await
}

pub async fn login_with_phone(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    phone: &str,
    verify_code: &str,
) -> Result<UserLoginResult, RpcError> {
    let device = ctx.device_id.clone();
    client
        .call(
            RPC_PATH,
            "login_with_phone",
            ctx,
            None,
            false,
            2,
            |w| {
                // arg 1: PhoneLoginRequest
                w.write_struct_field(1, |w| {
                    // field 1: verify_code_request (PhoneVerifyCodeRequest)
                    w.write_struct_field(1, |w| {
                        w.write_string_field(1, phone);
                        w.write_string_field(2, verify_code);
                    });
                    // field 3: device (string)
                    w.write_string_field(3, &device);
                });
            },
            |r, _| read_user_login_result(r),
        )
        .await
}

pub async fn check_access_token(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<AccessTokenCheckResult, RpcError> {
    let device = ctx.device_id.clone();
    client
        .call(
            RPC_PATH,
            "check_access_token",
            ctx,
            Some(access_token),
            true,
            2,
            |w| {
                w.write_string_field(1, &device);
            },
            |r, _| {
                let mut res = AccessTokenCheckResult::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::Binary => {
                        res.access_token = r.read_string()?;
                        Ok(())
                    }
                    2 if f.field_type == CompactType::Binary => {
                        res.last_device = r.read_string()?;
                        Ok(())
                    }
                    3 if f.field_type == CompactType::I32 => {
                        res.is_new_user = r.read_i32()?;
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(res)
            },
        )
        .await
}

pub async fn get_profile(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<UserProfile, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_profile",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| {
                let mut p = UserProfile::default();
                r.read_struct(|r, f| match f.field_id {
                    1 if f.field_type == CompactType::Binary => {
                        p.nickname = r.read_string()?;
                        Ok(())
                    }
                    2 if f.field_type == CompactType::I32 => {
                        p.gender_id = r.read_i32()?;
                        Ok(())
                    }
                    3 if f.field_type == CompactType::Binary => {
                        p.avatar = r.read_string()?;
                        Ok(())
                    }
                    4 if f.field_type == CompactType::I64 => {
                        p.unique_id = r.read_i64()?;
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                })?;
                Ok(p)
            },
        )
        .await
}

pub async fn get_bind_info(
    client: &ThriftHttpClient,
    ctx: &ClientContext,
    access_token: &str,
) -> Result<Vec<UserBindInfo>, RpcError> {
    client
        .call(
            RPC_PATH,
            "get_bind_info",
            ctx,
            Some(access_token),
            true,
            2,
            |_| {},
            |r, _| {
                let (_, len) = r.read_list_begin()?;
                let mut items = Vec::with_capacity(len);
                for _ in 0..len {
                    let mut b = UserBindInfo::default();
                    r.read_struct(|r, f| match f.field_id {
                        1 if f.field_type == CompactType::Binary => {
                            b.provider = r.read_string()?;
                            Ok(())
                        }
                        2 if f.field_type == CompactType::Binary => {
                            b.openid = r.read_string()?;
                            Ok(())
                        }
                        3 if f.field_type == CompactType::Binary => {
                            b.unionid = r.read_string()?;
                            Ok(())
                        }
                        4 if f.field_type == CompactType::Binary => {
                            b.nickname = r.read_string()?;
                            Ok(())
                        }
                        _ => r.skip(f.field_type),
                    })?;
                    items.push(b);
                }
                Ok(items)
            },
        )
        .await
}

fn read_user_login_result(r: &mut CompactReader<'_>) -> Result<UserLoginResult, CompactError> {
    let mut res = UserLoginResult::default();
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::Binary => {
            res.access_token = r.read_string()?;
            Ok(())
        }
        2 if f.field_type == CompactType::I32 => {
            res.is_new_user = r.read_i32()?;
            Ok(())
        }
        3 if f.field_type == CompactType::Binary => {
            res.email = r.read_string()?;
            Ok(())
        }
        4 if f.field_type == CompactType::Binary => {
            res.public_key = r.read_string()?;
            Ok(())
        }
        5 if f.field_type == CompactType::Binary => {
            res.last_device = r.read_string()?;
            Ok(())
        }
        6 if f.field_type == CompactType::I64 => {
            res.unique_id = r.read_i64()?;
            Ok(())
        }
        7 if f.field_type == CompactType::Binary => {
            res.phone = r.read_string()?;
            Ok(())
        }
        8 if f.field_type == CompactType::I32 => {
            res.force_bind_phone = r.read_i32()?;
            Ok(())
        }
        9 if f.field_type == CompactType::I32 => {
            res.role_new = r.read_i32()?;
            Ok(())
        }
        10 if f.field_type == CompactType::Struct => {
            let mut role = RoleInfo::default();
            r.read_struct(|r, rf| match rf.field_id {
                1 if rf.field_type == CompactType::I32 => {
                    role.role_up = r.read_i32()?;
                    Ok(())
                }
                2 if rf.field_type == CompactType::I32 => {
                    role.grade = r.read_i32()?;
                    Ok(())
                }
                _ => r.skip(rf.field_type),
            })?;
            res.role = Some(role);
            Ok(())
        }
        11 if f.field_type == CompactType::I32 => {
            res.game_mode = r.read_i32()?;
            Ok(())
        }
        _ => r.skip(f.field_type),
    })?;
    Ok(res)
}
