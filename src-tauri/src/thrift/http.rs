//! Gzipped Thrift-over-HTTP client matching `com.baicizhan.client.business.thrift.{m,f,a,n}`.

use crate::logging::DiagnosticLogger;
use crate::thrift::compact::{CompactError, CompactReader, CompactType, CompactWriter, MessageType};
use crate::thrift::cookies::ClientContext;
use crate::thrift::hosts::build_rpc_url;
use crate::thrift::transport::{decode_frame, encode_frame, FrameError};
use chrono::Utc;
use flate2::write::GzEncoder;
use flate2::Compression;
use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, CONTENT_ENCODING, CONTENT_TYPE, COOKIE, USER_AGENT};
use serde::Serialize;
use std::io::Write;
use std::sync::atomic::{AtomicI32, Ordering};
use std::time::Duration;
use thiserror::Error;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceException {
    pub kind: String,
    pub from_service: String,
    pub from_method: String,
    pub code: i32,
    pub message: String,
}

#[derive(Debug, Error)]
pub enum RpcError {
    #[error("missing authentication token for {0}")]
    MissingToken(String),
    #[error("http transport error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("unexpected HTTP status {0}")]
    HttpStatus(u16),
    #[error("gzip encode error: {0}")]
    Io(#[from] std::io::Error),
    #[error("frame error: {0}")]
    Frame(#[from] FrameError),
    #[error("compact protocol error: {0}")]
    Compact(#[from] CompactError),
    #[error("service logic exception ({code}): {message}")]
    Logic {
        code: i32,
        message: String,
        detail: ServiceException,
    },
    #[error("service system exception ({code}): {message}")]
    System {
        code: i32,
        message: String,
        detail: ServiceException,
    },
    #[error("missing success field in RPC reply for {0}")]
    MissingResult(String),
}

pub struct ThriftHttpClient {
    http: reqwest::Client,
    seq: AtomicI32,
    logger: DiagnosticLogger,
}

impl ThriftHttpClient {
    pub fn new(logger: DiagnosticLogger) -> Result<Self, RpcError> {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_millis(5000))
            .timeout(Duration::from_millis(15000))
            .gzip(true)
            .build()?;
        Ok(Self {
            http,
            seq: AtomicI32::new(1),
            logger,
        })
    }

    pub async fn call<W, R, T>(
        &self,
        rpc_path: &str,
        method: &str,
        ctx: &ClientContext,
        access_token: Option<&str>,
        require_token: bool,
        max_attempts: usize,
        write_args: W,
        read_success: R,
    ) -> Result<T, RpcError>
    where
        W: FnOnce(&mut CompactWriter),
        R: FnOnce(&mut CompactReader<'_>, CompactType) -> Result<T, CompactError>,
    {
        if require_token && access_token.map(|s| s.is_empty()).unwrap_or(true) {
            return Err(RpcError::MissingToken(format!("{rpc_path}/{method}")));
        }

        let seq_id = self.seq.fetch_add(1, Ordering::Relaxed);
        let mut writer = CompactWriter::new();
        writer.write_message_begin(method, MessageType::Call, seq_id);
        writer.write_struct_begin();
        write_args(&mut writer);
        writer.write_struct_end();

        let framed = encode_frame(&writer.into_bytes())?;
        let mut gz = GzEncoder::new(Vec::new(), Compression::default());
        gz.write_all(&framed)?;
        let compressed_body = gz.finish()?;

        let cookie_header = ctx.build_cookie_header(access_token);
        let user_agent = ctx.user_agent();

        let attempts = max_attempts.max(1);
        let mut last_err: Option<RpcError> = None;

        for attempt in 0..attempts {
            let url = build_rpc_url(rpc_path, method, attempt, Utc::now().timestamp_millis());
            self.logger.info(
                "thrift",
                &format!("RPC call {rpc_path}/{method} attempt={}", attempt + 1),
            );

            let mut headers = HeaderMap::new();
            headers.insert(ACCEPT, HeaderValue::from_static("application/x-thrift"));
            headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/x-thrift"));
            headers.insert(CONTENT_ENCODING, HeaderValue::from_static("gzip"));
            headers.insert("Compress-Type", HeaderValue::from_static("gzip"));
            if let Ok(ua) = HeaderValue::from_str(&user_agent) {
                headers.insert(USER_AGENT, ua);
            }
            if let Ok(ck) = HeaderValue::from_str(&cookie_header) {
                headers.insert(COOKIE, ck);
            }

            let resp = match self
                .http
                .post(&url)
                .headers(headers)
                .body(compressed_body.clone())
                .send()
                .await
            {
                Ok(r) => r,
                Err(e) => {
                    self.logger.warn(
                        "thrift",
                        &format!("RPC network error on {rpc_path}/{method}: {e}"),
                    );
                    last_err = Some(RpcError::Http(e));
                    continue;
                }
            };

            let status = resp.status().as_u16();
            if !(200..300).contains(&status) {
                self.logger.warn(
                    "thrift",
                    &format!("RPC HTTP {status} on {rpc_path}/{method}"),
                );
                last_err = Some(RpcError::HttpStatus(status));
                continue;
            }

            let bytes = resp.bytes().await?;
            let frame_body = decode_frame(&bytes)?;
            let mut reader = CompactReader::new(frame_body);
            let hdr = reader.read_message_begin()?;
            if hdr.msg_type == MessageType::Exception {
                let app_err = reader.read_application_exception()?;
                return Err(RpcError::Compact(app_err));
            }

            let mut success_val: Option<T> = None;
            let mut sys_ex: Option<ServiceException> = None;
            let mut logic_ex: Option<ServiceException> = None;
            let mut read_fn = Some(read_success);

            reader.read_struct(|r, field| match field.field_id {
                0 => {
                    if let Some(f) = read_fn.take() {
                        success_val = Some(f(r, field.field_type)?);
                    } else {
                        r.skip(field.field_type)?;
                    }
                    Ok(())
                }
                1 if field.field_type == CompactType::Struct => {
                    sys_ex = Some(read_service_exception(r, "SystemException")?);
                    Ok(())
                }
                2 if field.field_type == CompactType::Struct => {
                    logic_ex = Some(read_service_exception(r, "LogicException")?);
                    Ok(())
                }
                _ => r.skip(field.field_type),
            })?;

            if let Some(ex) = logic_ex {
                self.logger.warn(
                    "thrift",
                    &format!(
                        "LogicException on {rpc_path}/{method}: code={} msg={}",
                        ex.code, ex.message
                    ),
                );
                return Err(RpcError::Logic {
                    code: ex.code,
                    message: ex.message.clone(),
                    detail: ex,
                });
            }
            if let Some(ex) = sys_ex {
                self.logger.error(
                    "thrift",
                    &format!(
                        "SystemException on {rpc_path}/{method}: code={} msg={}",
                        ex.code, ex.message
                    ),
                );
                return Err(RpcError::System {
                    code: ex.code,
                    message: ex.message.clone(),
                    detail: ex,
                });
            }

            return success_val.ok_or_else(|| RpcError::MissingResult(method.to_string()));
        }

        Err(last_err.unwrap_or_else(|| RpcError::HttpStatus(0)))
    }

    pub async fn call_void<W>(
        &self,
        rpc_path: &str,
        method: &str,
        ctx: &ClientContext,
        access_token: Option<&str>,
        require_token: bool,
        max_attempts: usize,
        write_args: W,
    ) -> Result<(), RpcError>
    where
        W: FnOnce(&mut CompactWriter),
    {
        match self
            .call(
                rpc_path,
                method,
                ctx,
                access_token,
                require_token,
                max_attempts,
                write_args,
                |r, ft| {
                    r.skip(ft)?;
                    Ok(())
                },
            )
            .await
        {
            Ok(()) | Err(RpcError::MissingResult(_)) => Ok(()),
            Err(e) => Err(e),
        }
    }
}

fn read_service_exception(
    r: &mut CompactReader<'_>,
    kind: &str,
) -> Result<ServiceException, CompactError> {
    let mut ex = ServiceException {
        kind: kind.to_string(),
        from_service: String::new(),
        from_method: String::new(),
        code: 0,
        message: String::new(),
    };
    r.read_struct(|r, f| match f.field_id {
        1 if f.field_type == CompactType::Binary => {
            ex.from_service = r.read_string()?;
            Ok(())
        }
        2 if f.field_type == CompactType::Binary => {
            ex.from_method = r.read_string()?;
            Ok(())
        }
        3 if f.field_type == CompactType::I32 => {
            ex.code = r.read_i32()?;
            Ok(())
        }
        4 if f.field_type == CompactType::Binary => {
            ex.message = r.read_string()?;
            Ok(())
        }
        _ => r.skip(f.field_type),
    })?;
    Ok(ex)
}
