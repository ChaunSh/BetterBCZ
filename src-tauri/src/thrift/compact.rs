//! Pure-Rust Apache Thrift `TCompactProtocol` encoder and decoder.
//! Matches Baicizhan Android's `org.apache.thrift.protocol.TCompactProtocol` wire format.

use thiserror::Error;

pub const PROTOCOL_ID: u8 = 0x82;
pub const VERSION: u8 = 1;
pub const VERSION_MASK: u8 = 0x1F;
pub const TYPE_MASK: u8 = 0xE0;
pub const TYPE_SHIFT_AMOUNT: u8 = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum MessageType {
    Call = 1,
    Reply = 2,
    Exception = 3,
    Oneway = 4,
}

/// Compact protocol type codes (distinct from standard Thrift TType bytes).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum CompactType {
    Stop = 0,
    BooleanTrue = 1,
    BooleanFalse = 2,
    Byte = 3,
    I16 = 4,
    I32 = 5,
    I64 = 6,
    Double = 7,
    Binary = 8,
    List = 9,
    Set = 10,
    Map = 11,
    Struct = 12,
}

impl CompactType {
    pub fn from_u8(v: u8) -> Result<Self, CompactError> {
        match v {
            0 => Ok(Self::Stop),
            1 => Ok(Self::BooleanTrue),
            2 => Ok(Self::BooleanFalse),
            3 => Ok(Self::Byte),
            4 => Ok(Self::I16),
            5 => Ok(Self::I32),
            6 => Ok(Self::I64),
            7 => Ok(Self::Double),
            8 => Ok(Self::Binary),
            9 => Ok(Self::List),
            10 => Ok(Self::Set),
            11 => Ok(Self::Map),
            12 => Ok(Self::Struct),
            _ => Err(CompactError::InvalidType(v)),
        }
    }
}

#[derive(Debug, Error)]
pub enum CompactError {
    #[error("unexpected EOF while decoding thrift compact payload")]
    Eof,
    #[error("invalid protocol id: 0x{0:02x}")]
    InvalidProtocolId(u8),
    #[error("unsupported protocol version: {0}")]
    UnsupportedVersion(u8),
    #[error("invalid compact type: {0}")]
    InvalidType(u8),
    #[error("invalid utf-8 string: {0}")]
    Utf8(#[from] std::string::FromUtf8Error),
    #[error("varint overflow")]
    VarintOverflow,
    #[error("negative length: {0}")]
    NegativeLength(i32),
    #[error("thrift application exception ({code}): {message}")]
    ApplicationException { code: i32, message: String },
    #[error("unexpected message type: {0}")]
    UnexpectedMessageType(u8),
}

pub struct CompactWriter {
    buf: Vec<u8>,
    last_field_stack: Vec<i16>,
    last_field_id: i16,
}

impl CompactWriter {
    pub fn new() -> Self {
        Self {
            buf: Vec::with_capacity(256),
            last_field_stack: Vec::new(),
            last_field_id: 0,
        }
    }

    pub fn into_bytes(self) -> Vec<u8> {
        self.buf
    }

    pub fn write_message_begin(&mut self, name: &str, msg_type: MessageType, seq_id: i32) {
        self.buf.push(PROTOCOL_ID);
        self.buf
            .push((VERSION & VERSION_MASK) | (((msg_type as u8) << TYPE_SHIFT_AMOUNT) & TYPE_MASK));
        self.write_varint_u32(seq_id as u32);
        self.write_string(name);
    }

    pub fn write_struct_begin(&mut self) {
        self.last_field_stack.push(self.last_field_id);
        self.last_field_id = 0;
    }

    pub fn write_struct_end(&mut self) {
        self.buf.push(CompactType::Stop as u8);
        self.last_field_id = self.last_field_stack.pop().unwrap_or(0);
    }

    fn write_field_header(&mut self, field_id: i16, ctype: CompactType) {
        let delta = field_id - self.last_field_id;
        if delta > 0 && delta <= 15 {
            self.buf.push(((delta as u8) << 4) | (ctype as u8));
        } else {
            self.buf.push(ctype as u8);
            self.write_i16(field_id);
        }
        self.last_field_id = field_id;
    }

    pub fn write_bool_field(&mut self, field_id: i16, value: bool) {
        let ctype = if value {
            CompactType::BooleanTrue
        } else {
            CompactType::BooleanFalse
        };
        self.write_field_header(field_id, ctype);
    }

    pub fn write_byte_field(&mut self, field_id: i16, value: i8) {
        self.write_field_header(field_id, CompactType::Byte);
        self.buf.push(value as u8);
    }

    pub fn write_i16_field(&mut self, field_id: i16, value: i16) {
        self.write_field_header(field_id, CompactType::I16);
        self.write_i16(value);
    }

    pub fn write_i32_field(&mut self, field_id: i16, value: i32) {
        self.write_field_header(field_id, CompactType::I32);
        self.write_i32(value);
    }

    pub fn write_i64_field(&mut self, field_id: i16, value: i64) {
        self.write_field_header(field_id, CompactType::I64);
        self.write_i64(value);
    }

    pub fn write_double_field(&mut self, field_id: i16, value: f64) {
        self.write_field_header(field_id, CompactType::Double);
        self.write_double(value);
    }

    pub fn write_string_field(&mut self, field_id: i16, value: &str) {
        self.write_field_header(field_id, CompactType::Binary);
        self.write_string(value);
    }

    pub fn write_binary_field(&mut self, field_id: i16, value: &[u8]) {
        self.write_field_header(field_id, CompactType::Binary);
        self.write_binary(value);
    }

    pub fn write_struct_field<F>(&mut self, field_id: i16, f: F)
    where
        F: FnOnce(&mut Self),
    {
        self.write_field_header(field_id, CompactType::Struct);
        self.write_struct_begin();
        f(self);
        self.write_struct_end();
    }

    pub fn write_list_field<T, F>(&mut self, field_id: i16, elem_type: CompactType, items: &[T], mut f: F)
    where
        F: FnMut(&mut Self, &T),
    {
        self.write_field_header(field_id, CompactType::List);
        self.write_list_begin(elem_type, items.len());
        for item in items {
            f(self, item);
        }
    }

    pub fn write_list_begin(&mut self, elem_type: CompactType, len: usize) {
        if len <= 14 {
            self.buf.push(((len as u8) << 4) | (elem_type as u8));
        } else {
            self.buf.push(0xF0 | (elem_type as u8));
            self.write_varint_u32(len as u32);
        }
    }

    pub fn write_i16(&mut self, n: i16) {
        self.write_varint_u32(zigzag_i32(n as i32));
    }

    pub fn write_i32(&mut self, n: i32) {
        self.write_varint_u32(zigzag_i32(n));
    }

    pub fn write_i64(&mut self, n: i64) {
        self.write_varint_u64(zigzag_i64(n));
    }

    pub fn write_double(&mut self, n: f64) {
        // Thrift TCompactProtocol uses little-endian IEEE 754 doubles (Apache Thrift 0.9+ Java)
        self.buf.extend_from_slice(&n.to_le_bytes());
    }

    pub fn write_string(&mut self, s: &str) {
        self.write_binary(s.as_bytes());
    }

    pub fn write_binary(&mut self, bytes: &[u8]) {
        self.write_varint_u32(bytes.len() as u32);
        self.buf.extend_from_slice(bytes);
    }

    fn write_varint_u32(&mut self, mut n: u32) {
        loop {
            if (n & !0x7F) == 0 {
                self.buf.push(n as u8);
                return;
            }
            self.buf.push(((n & 0x7F) as u8) | 0x80);
            n >>= 7;
        }
    }

    fn write_varint_u64(&mut self, mut n: u64) {
        loop {
            if (n & !0x7F) == 0 {
                self.buf.push(n as u8);
                return;
            }
            self.buf.push(((n & 0x7F) as u8) | 0x80);
            n >>= 7;
        }
    }
}

pub struct CompactReader<'a> {
    data: &'a [u8],
    pos: usize,
    last_field_stack: Vec<i16>,
    last_field_id: i16,
    bool_field_value: Option<bool>,
}

#[derive(Debug, Clone)]
pub struct MessageHeader {
    pub name: String,
    pub msg_type: MessageType,
    pub seq_id: i32,
}

#[derive(Debug, Clone, Copy)]
pub struct FieldHeader {
    pub field_id: i16,
    pub field_type: CompactType,
}

impl<'a> CompactReader<'a> {
    pub fn new(data: &'a [u8]) -> Self {
        Self {
            data,
            pos: 0,
            last_field_stack: Vec::new(),
            last_field_id: 0,
            bool_field_value: None,
        }
    }

    pub fn read_message_begin(&mut self) -> Result<MessageHeader, CompactError> {
        let proto_id = self.read_u8()?;
        if proto_id != PROTOCOL_ID {
            return Err(CompactError::InvalidProtocolId(proto_id));
        }
        let ver_and_type = self.read_u8()?;
        let version = ver_and_type & VERSION_MASK;
        if version != VERSION {
            return Err(CompactError::UnsupportedVersion(version));
        }
        let raw_type = (ver_and_type >> TYPE_SHIFT_AMOUNT) & 0x07;
        let msg_type = match raw_type {
            1 => MessageType::Call,
            2 => MessageType::Reply,
            3 => MessageType::Exception,
            4 => MessageType::Oneway,
            _ => return Err(CompactError::UnexpectedMessageType(raw_type)),
        };
        let seq_id = self.read_varint_u32()? as i32;
        let name = self.read_string()?;
        Ok(MessageHeader {
            name,
            msg_type,
            seq_id,
        })
    }

    pub fn read_application_exception(&mut self) -> Result<CompactError, CompactError> {
        let mut message = String::new();
        let mut code = 0;
        self.read_struct(|r, field| match field.field_id {
            1 if field.field_type == CompactType::Binary => {
                message = r.read_string()?;
                Ok(())
            }
            2 if field.field_type == CompactType::I32 => {
                code = r.read_i32()?;
                Ok(())
            }
            _ => r.skip(field.field_type),
        })?;
        Ok(CompactError::ApplicationException { code, message })
    }

    pub fn read_struct<F>(&mut self, mut f: F) -> Result<(), CompactError>
    where
        F: FnMut(&mut Self, FieldHeader) -> Result<(), CompactError>,
    {
        self.last_field_stack.push(self.last_field_id);
        self.last_field_id = 0;
        loop {
            let Some(field) = self.read_field_begin()? else {
                break;
            };
            f(self, field)?;
        }
        self.last_field_id = self.last_field_stack.pop().unwrap_or(0);
        Ok(())
    }

    fn read_field_begin(&mut self) -> Result<Option<FieldHeader>, CompactError> {
        let byte = self.read_u8()?;
        if byte == CompactType::Stop as u8 {
            return Ok(None);
        }
        let delta = (byte & 0xF0) >> 4;
        let ctype = CompactType::from_u8(byte & 0x0F)?;
        let field_id = if delta == 0 {
            self.read_i16()?
        } else {
            self.last_field_id + (delta as i16)
        };
        if ctype == CompactType::BooleanTrue {
            self.bool_field_value = Some(true);
        } else if ctype == CompactType::BooleanFalse {
            self.bool_field_value = Some(false);
        }
        self.last_field_id = field_id;
        Ok(Some(FieldHeader {
            field_id,
            field_type: ctype,
        }))
    }

    pub fn read_bool(&mut self) -> Result<bool, CompactError> {
        if let Some(v) = self.bool_field_value.take() {
            return Ok(v);
        }
        Ok(self.read_u8()? == 1)
    }

    pub fn read_byte(&mut self) -> Result<i8, CompactError> {
        Ok(self.read_u8()? as i8)
    }

    pub fn read_i16(&mut self) -> Result<i16, CompactError> {
        Ok(unzigzag_i32(self.read_varint_u32()?) as i16)
    }

    pub fn read_i32(&mut self) -> Result<i32, CompactError> {
        Ok(unzigzag_i32(self.read_varint_u32()?))
    }

    pub fn read_i64(&mut self) -> Result<i64, CompactError> {
        Ok(unzigzag_i64(self.read_varint_u64()?))
    }

    pub fn read_double(&mut self) -> Result<f64, CompactError> {
        let bytes = self.read_exact(8)?;
        Ok(f64::from_le_bytes(bytes.try_into().unwrap()))
    }

    pub fn read_binary(&mut self) -> Result<Vec<u8>, CompactError> {
        let len = self.read_varint_u32()? as i32;
        if len < 0 {
            return Err(CompactError::NegativeLength(len));
        }
        Ok(self.read_exact(len as usize)?.to_vec())
    }

    pub fn read_string(&mut self) -> Result<String, CompactError> {
        let bytes = self.read_binary()?;
        Ok(String::from_utf8(bytes)?)
    }

    pub fn read_list_begin(&mut self) -> Result<(CompactType, usize), CompactError> {
        let size_and_type = self.read_u8()?;
        let mut size = ((size_and_type >> 4) & 0x0F) as usize;
        if size == 15 {
            size = self.read_varint_u32()? as usize;
        }
        let elem_type = CompactType::from_u8(size_and_type & 0x0F)?;
        Ok((elem_type, size))
    }

    pub fn read_map_begin(&mut self) -> Result<(CompactType, CompactType, usize), CompactError> {
        let size = self.read_varint_u32()? as usize;
        if size == 0 {
            return Ok((CompactType::Stop, CompactType::Stop, 0));
        }
        let kv_types = self.read_u8()?;
        let key_type = CompactType::from_u8((kv_types >> 4) & 0x0F)?;
        let val_type = CompactType::from_u8(kv_types & 0x0F)?;
        Ok((key_type, val_type, size))
    }

    pub fn skip(&mut self, ctype: CompactType) -> Result<(), CompactError> {
        match ctype {
            CompactType::Stop => Ok(()),
            CompactType::BooleanTrue | CompactType::BooleanFalse => {
                let _ = self.read_bool()?;
                Ok(())
            }
            CompactType::Byte => {
                let _ = self.read_u8()?;
                Ok(())
            }
            CompactType::I16 => {
                let _ = self.read_i16()?;
                Ok(())
            }
            CompactType::I32 => {
                let _ = self.read_i32()?;
                Ok(())
            }
            CompactType::I64 => {
                let _ = self.read_i64()?;
                Ok(())
            }
            CompactType::Double => {
                let _ = self.read_double()?;
                Ok(())
            }
            CompactType::Binary => {
                let _ = self.read_binary()?;
                Ok(())
            }
            CompactType::Struct => self.read_struct(|r, f| r.skip(f.field_type)),
            CompactType::List | CompactType::Set => {
                let (et, len) = self.read_list_begin()?;
                for _ in 0..len {
                    self.skip(et)?;
                }
                Ok(())
            }
            CompactType::Map => {
                let (kt, vt, len) = self.read_map_begin()?;
                for _ in 0..len {
                    self.skip(kt)?;
                    self.skip(vt)?;
                }
                Ok(())
            }
        }
    }

    fn read_u8(&mut self) -> Result<u8, CompactError> {
        if self.pos >= self.data.len() {
            return Err(CompactError::Eof);
        }
        let b = self.data[self.pos];
        self.pos += 1;
        Ok(b)
    }

    fn read_exact(&mut self, n: usize) -> Result<&'a [u8], CompactError> {
        if self.pos + n > self.data.len() {
            return Err(CompactError::Eof);
        }
        let slice = &self.data[self.pos..self.pos + n];
        self.pos += n;
        Ok(slice)
    }

    fn read_varint_u32(&mut self) -> Result<u32, CompactError> {
        let mut result: u32 = 0;
        let mut shift = 0;
        loop {
            let b = self.read_u8()?;
            result |= ((b & 0x7F) as u32) << shift;
            if (b & 0x80) == 0 {
                return Ok(result);
            }
            shift += 7;
            if shift >= 35 {
                return Err(CompactError::VarintOverflow);
            }
        }
    }

    fn read_varint_u64(&mut self) -> Result<u64, CompactError> {
        let mut result: u64 = 0;
        let mut shift = 0;
        loop {
            let b = self.read_u8()?;
            result |= ((b & 0x7F) as u64) << shift;
            if (b & 0x80) == 0 {
                return Ok(result);
            }
            shift += 7;
            if shift >= 70 {
                return Err(CompactError::VarintOverflow);
            }
        }
    }
}

fn zigzag_i32(n: i32) -> u32 {
    ((n << 1) ^ (n >> 31)) as u32
}

fn unzigzag_i32(n: u32) -> i32 {
    ((n >> 1) as i32) ^ -((n & 1) as i32)
}

fn zigzag_i64(n: i64) -> u64 {
    ((n << 1) ^ (n >> 63)) as u64
}

fn unzigzag_i64(n: u64) -> i64 {
    ((n >> 1) as i64) ^ -((n & 1) as i64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrips_message_and_nested_struct() {
        let mut w = CompactWriter::new();
        w.write_message_begin("login_with_phone", MessageType::Call, 1);
        w.write_struct_begin();
        w.write_struct_field(1, |w| {
            w.write_struct_field(1, |w| {
                w.write_string_field(1, "13800138000");
                w.write_string_field(2, "123456");
            });
            w.write_string_field(3, "dev-uuid-1");
        });
        w.write_bool_field(20, true);
        w.write_i32_field(21, -42);
        w.write_i64_field(22, 1_733_591_234_567);
        w.write_list_field(23, CompactType::I32, &[10, 20, -30], |w, v| w.write_i32(*v));
        w.write_struct_end();

        let bytes = w.into_bytes();
        let mut r = CompactReader::new(&bytes);
        let hdr = r.read_message_begin().unwrap();
        assert_eq!(hdr.name, "login_with_phone");
        assert_eq!(hdr.msg_type, MessageType::Call);
        assert_eq!(hdr.seq_id, 1);

        let mut phone = String::new();
        let mut code = String::new();
        let mut device = String::new();
        let mut flag = false;
        let mut neg = 0i32;
        let mut ts = 0i64;
        let mut nums = Vec::new();

        r.read_struct(|r, f| match f.field_id {
            1 => r.read_struct(|r, f| match f.field_id {
                1 => r.read_struct(|r, f| match f.field_id {
                    1 => {
                        phone = r.read_string()?;
                        Ok(())
                    }
                    2 => {
                        code = r.read_string()?;
                        Ok(())
                    }
                    _ => r.skip(f.field_type),
                }),
                3 => {
                    device = r.read_string()?;
                    Ok(())
                }
                _ => r.skip(f.field_type),
            }),
            20 => {
                flag = r.read_bool()?;
                Ok(())
            }
            21 => {
                neg = r.read_i32()?;
                Ok(())
            }
            22 => {
                ts = r.read_i64()?;
                Ok(())
            }
            23 => {
                let (_, len) = r.read_list_begin()?;
                for _ in 0..len {
                    nums.push(r.read_i32()?);
                }
                Ok(())
            }
            _ => r.skip(f.field_type),
        })
        .unwrap();

        assert_eq!(phone, "13800138000");
        assert_eq!(code, "123456");
        assert_eq!(device, "dev-uuid-1");
        assert!(flag);
        assert_eq!(neg, -42);
        assert_eq!(ts, 1_733_591_234_567);
        assert_eq!(nums, vec![10, 20, -30]);
    }
}
