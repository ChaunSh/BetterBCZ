//! Standard 4-byte big-endian `TFramedTransport` matching `com.baicizhan.client.business.thrift.l`.

use thiserror::Error;

pub const MAX_FRAME_SIZE: usize = 16_384_000;

#[derive(Debug, Error)]
pub enum FrameError {
    #[error("frame payload too short (expected at least 4 bytes, got {0})")]
    TooShort(usize),
    #[error("negative frame size: {0}")]
    NegativeSize(i32),
    #[error("frame size ({0}) exceeds max length ({MAX_FRAME_SIZE})")]
    TooLarge(usize),
    #[error("incomplete frame (header declared {declared} bytes, got {actual})")]
    Incomplete { declared: usize, actual: usize },
}

pub fn encode_frame(payload: &[u8]) -> Result<Vec<u8>, FrameError> {
    if payload.len() > MAX_FRAME_SIZE {
        return Err(FrameError::TooLarge(payload.len()));
    }
    let mut out = Vec::with_capacity(4 + payload.len());
    out.extend_from_slice(&(payload.len() as i32).to_be_bytes());
    out.extend_from_slice(payload);
    Ok(out)
}

pub fn decode_frame(framed: &[u8]) -> Result<&[u8], FrameError> {
    if framed.len() < 4 {
        return Err(FrameError::TooShort(framed.len()));
    }
    let size = i32::from_be_bytes([framed[0], framed[1], framed[2], framed[3]]);
    if size < 0 {
        return Err(FrameError::NegativeSize(size));
    }
    let usize_len = size as usize;
    if usize_len > MAX_FRAME_SIZE {
        return Err(FrameError::TooLarge(usize_len));
    }
    let body = &framed[4..];
    if body.len() < usize_len {
        return Err(FrameError::Incomplete {
            declared: usize_len,
            actual: body.len(),
        });
    }
    Ok(&body[..usize_len])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_and_decodes_frame() {
        let payload = b"\x82\x21\x01hello";
        let framed = encode_frame(payload).unwrap();
        assert_eq!(&framed[..4], &[0, 0, 0, 8]);
        assert_eq!(decode_frame(&framed).unwrap(), payload);
    }

    #[test]
    fn rejects_negative_and_oversized_frames() {
        let neg = (-1i32).to_be_bytes();
        assert!(matches!(decode_frame(&neg), Err(FrameError::NegativeSize(-1))));
        let big = ((MAX_FRAME_SIZE + 1) as i32).to_be_bytes();
        assert!(matches!(decode_frame(&big), Err(FrameError::TooLarge(_))));
    }
}
