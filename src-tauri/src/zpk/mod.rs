//! Pure-Rust Baicizhan `ZPAK` v0300 binary archive reader.
//! Format specification extracted from `Lqf/e`, `Lqf/e$a`, `Lqf/e$b`, `Lqf/b` (`classes12.dex`):
//! - Little-endian 128-byte `PackageHeader` (magic `0x4b41505a` = "ZPAK", version `0x30303330` = "0300")
//! - 48-byte `FileEntry` records at `file_entry_offset`
//! - Filename table at `filename_offset` (optionally zlib-compressed when `all_filename_size != origin_filenames_size`)
//! - File entry payloads (optionally zlib-compressed when `flag & 1 != 0` or `pack_size != origin_size`)

use flate2::read::ZlibDecoder;
use serde::Serialize;
use std::collections::HashMap;
use std::io::Read;
use thiserror::Error;

pub const ZPAK_MAGIC: u32 = 0x4b41_505a; // "ZPAK" LE
pub const ZPAK_HEADER_SIZE: usize = 128;
pub const ZPAK_ENTRY_SIZE: usize = 48;

#[derive(Debug, Error)]
pub enum ZpkError {
    #[error("ZPAK archive too small: {0} bytes")]
    TooSmall(usize),
    #[error("invalid ZPAK magic: 0x{0:08x}")]
    InvalidMagic(u32),
    #[error("corrupt ZPAK offset/length out of bounds")]
    OutOfBounds,
    #[error("zlib decompression failed: {0}")]
    Decompress(#[from] std::io::Error),
    #[error("entry not found in ZPAK: {0}")]
    EntryNotFound(String),
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZpkHeader {
    pub sign: u32,
    pub version: u32,
    pub header_size: u32,
    pub file_count: u32,
    pub file_entry_offset: u64,
    pub filename_offset: u64,
    pub all_file_entry_size: u32,
    pub all_filename_size: u32,
    pub origin_filenames_size: u32,
    pub chunk_size: u32,
    pub flag: u32,
    pub file_entry_size: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZpkEntry {
    pub filename: String,
    pub byte_offset: u64,
    pub name_hash: u64,
    pub pack_size: u32,
    pub origin_size: u32,
    pub flag: u32,
    pub chunk_size: u32,
    pub content_hash: u64,
    pub available_size: u32,
}

pub struct ZpkArchive<'a> {
    data: &'a [u8],
    pub header: ZpkHeader,
    pub entries: HashMap<String, ZpkEntry>,
}

impl<'a> ZpkArchive<'a> {
    pub fn parse(data: &'a [u8]) -> Result<Self, ZpkError> {
        if data.len() < ZPAK_HEADER_SIZE {
            return Err(ZpkError::TooSmall(data.len()));
        }

        let sign = read_u32_le(data, 0)?;
        if sign != ZPAK_MAGIC {
            return Err(ZpkError::InvalidMagic(sign));
        }

        let header = ZpkHeader {
            sign,
            version: read_u32_le(data, 4)?,
            header_size: read_u32_le(data, 8)?,
            file_count: read_u32_le(data, 12)?,
            file_entry_offset: read_u64_le(data, 16)?,
            filename_offset: read_u64_le(data, 24)?,
            all_file_entry_size: read_u32_le(data, 32)?,
            all_filename_size: read_u32_le(data, 36)?,
            origin_filenames_size: read_u32_le(data, 40)?,
            chunk_size: read_u32_le(data, 44)?,
            flag: read_u32_le(data, 48)?,
            file_entry_size: read_u32_le(data, 52)?,
        };

        let entry_stride = (header.file_entry_size as usize).max(ZPAK_ENTRY_SIZE);
        let entry_start = header.file_entry_offset as usize;
        let count = header.file_count as usize;
        let entries_end = entry_start
            .checked_add(count.checked_mul(entry_stride).ok_or(ZpkError::OutOfBounds)?)
            .ok_or(ZpkError::OutOfBounds)?;
        if entries_end > data.len() {
            return Err(ZpkError::OutOfBounds);
        }

        // Read filename block (compressed if header flag or packed size differs)
        let fn_start = header.filename_offset as usize;
        let fn_end = fn_start
            .checked_add(header.all_filename_size as usize)
            .ok_or(ZpkError::OutOfBounds)?;
        if fn_end > data.len() {
            return Err(ZpkError::OutOfBounds);
        }
        let fn_raw = &data[fn_start..fn_end];
        let fn_bytes = if header.all_filename_size != header.origin_filenames_size
            && header.origin_filenames_size > 0
            && looks_like_zlib(fn_raw)
        {
            inflate_zlib(fn_raw)?
        } else {
            fn_raw.to_vec()
        };

        let names = parse_filename_table(&fn_bytes, count);
        let mut entries = HashMap::with_capacity(count);

        for i in 0..count {
            let off = entry_start + i * entry_stride;
            let filename = names
                .get(i)
                .cloned()
                .unwrap_or_else(|| format!("entry_{i}"));
            let entry = ZpkEntry {
                filename: filename.clone(),
                byte_offset: read_u64_le(data, off)?,
                name_hash: read_u64_le(data, off + 8)?,
                pack_size: read_u32_le(data, off + 16)?,
                origin_size: read_u32_le(data, off + 20)?,
                flag: read_u32_le(data, off + 24)?,
                chunk_size: read_u32_le(data, off + 28)?,
                content_hash: read_u64_le(data, off + 32)?,
                available_size: read_u32_le(data, off + 40)?,
            };
            entries.insert(filename, entry);
        }

        Ok(Self {
            data,
            header,
            entries,
        })
    }

    pub fn list_files(&self) -> Vec<String> {
        let mut keys: Vec<String> = self.entries.keys().cloned().collect();
        keys.sort();
        keys
    }

    pub fn read_file(&self, name: &str) -> Result<Vec<u8>, ZpkError> {
        let entry = self
            .entries
            .get(name)
            .or_else(|| {
                let trimmed = name.trim_start_matches('/');
                self.entries.get(trimmed)
            })
            .ok_or_else(|| ZpkError::EntryNotFound(name.to_string()))?;

        let start = entry.byte_offset as usize;
        let len = entry.pack_size as usize;
        let end = start.checked_add(len).ok_or(ZpkError::OutOfBounds)?;
        if end > self.data.len() {
            return Err(ZpkError::OutOfBounds);
        }
        let raw = &self.data[start..end];
        if (entry.flag & 1) != 0 || (entry.pack_size != entry.origin_size && looks_like_zlib(raw)) {
            Ok(inflate_zlib(raw)?)
        } else {
            Ok(raw.to_vec())
        }
    }
}

fn parse_filename_table(bytes: &[u8], expected: usize) -> Vec<String> {
    // Support both newline-separated/null-terminated and u64-length-prefixed strings (`Lqf/b;.d`).
    let mut names = Vec::with_capacity(expected);
    let mut pos = 0usize;
    let mut length_prefixed_ok = true;

    for _ in 0..expected {
        if pos + 8 > bytes.len() {
            length_prefixed_ok = false;
            break;
        }
        let len = u64::from_le_bytes(bytes[pos..pos + 8].try_into().unwrap()) as usize;
        pos += 8;
        if len > 4096 || pos + len > bytes.len() {
            length_prefixed_ok = false;
            break;
        }
        match std::str::from_utf8(&bytes[pos..pos + len]) {
            Ok(s) => names.push(s.to_string()),
            Err(_) => {
                length_prefixed_ok = false;
                break;
            }
        }
        pos += len;
    }

    if length_prefixed_ok && names.len() == expected {
        return names;
    }

    // Fallback: null- or newline-delimited UTF-8 table
    let text = String::from_utf8_lossy(bytes);
    text.split(|c| c == '\0' || c == '\n' || c == '\r')
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .collect()
}

fn looks_like_zlib(raw: &[u8]) -> bool {
    raw.len() >= 2 && raw[0] == 0x78 && matches!(raw[1], 0x01 | 0x5e | 0x9c | 0xda)
}

fn inflate_zlib(raw: &[u8]) -> Result<Vec<u8>, std::io::Error> {
    let mut dec = ZlibDecoder::new(raw);
    let mut out = Vec::new();
    dec.read_to_end(&mut out)?;
    Ok(out)
}

fn read_u32_le(data: &[u8], off: usize) -> Result<u32, ZpkError> {
    let slice = data.get(off..off + 4).ok_or(ZpkError::OutOfBounds)?;
    Ok(u32::from_le_bytes(slice.try_into().unwrap()))
}

fn read_u64_le(data: &[u8], off: usize) -> Result<u64, ZpkError> {
    let slice = data.get(off..off + 8).ok_or(ZpkError::OutOfBounds)?;
    Ok(u64::from_le_bytes(slice.try_into().unwrap()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::write::ZlibEncoder;
    use flate2::Compression;
    use std::io::Write;

    #[test]
    fn parses_synthetic_zpak_and_inflates_entry() {
        let mut payload_enc = ZlibEncoder::new(Vec::new(), Compression::default());
        payload_enc.write_all(br#"{"word":"stellar"}"#).unwrap();
        let compressed = payload_enc.finish().unwrap();

        let filename = b"meta.json";
        let mut fn_block = Vec::new();
        fn_block.extend_from_slice(&(filename.len() as u64).to_le_bytes());
        fn_block.extend_from_slice(filename);

        let payload_offset = ZPAK_HEADER_SIZE as u64;
        let entry_offset = payload_offset + compressed.len() as u64;
        let fn_offset = entry_offset + ZPAK_ENTRY_SIZE as u64;

        let mut buf = Vec::new();
        buf.extend_from_slice(&ZPAK_MAGIC.to_le_bytes());
        buf.extend_from_slice(&0x3030_3330u32.to_le_bytes());
        buf.extend_from_slice(&(ZPAK_HEADER_SIZE as u32).to_le_bytes());
        buf.extend_from_slice(&1u32.to_le_bytes());
        buf.extend_from_slice(&entry_offset.to_le_bytes());
        buf.extend_from_slice(&fn_offset.to_le_bytes());
        buf.extend_from_slice(&(ZPAK_ENTRY_SIZE as u32).to_le_bytes());
        buf.extend_from_slice(&(fn_block.len() as u32).to_le_bytes());
        buf.extend_from_slice(&(fn_block.len() as u32).to_le_bytes());
        buf.extend_from_slice(&4096u32.to_le_bytes());
        buf.extend_from_slice(&0u32.to_le_bytes());
        buf.extend_from_slice(&(ZPAK_ENTRY_SIZE as u32).to_le_bytes());
        buf.resize(ZPAK_HEADER_SIZE, 0);

        buf.extend_from_slice(&compressed);

        // 48-byte FileEntry
        buf.extend_from_slice(&payload_offset.to_le_bytes());
        buf.extend_from_slice(&0u64.to_le_bytes());
        buf.extend_from_slice(&(compressed.len() as u32).to_le_bytes());
        buf.extend_from_slice(&(18u32).to_le_bytes());
        buf.extend_from_slice(&1u32.to_le_bytes()); // flag = compressed
        buf.extend_from_slice(&4096u32.to_le_bytes());
        buf.extend_from_slice(&0u64.to_le_bytes());
        buf.extend_from_slice(&(compressed.len() as u32).to_le_bytes());
        buf.extend_from_slice(&0u32.to_le_bytes());

        buf.extend_from_slice(&fn_block);

        let arc = ZpkArchive::parse(&buf).unwrap();
        assert_eq!(arc.list_files(), vec!["meta.json"]);
        let raw = arc.read_file("meta.json").unwrap();
        assert_eq!(raw, br#"{"word":"stellar"}"#);
    }
}
