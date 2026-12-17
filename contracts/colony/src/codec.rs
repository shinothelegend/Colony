//! Small no_std encoders: the CAP-84 W-strkey, base64url for WebAuthn challenges, and the
//! calendar month used by envelope windows.

/// Strkey version byte for a muxed contract address: 22 << 3 (CAP-84).
const VERSION_MUXED_CONTRACT: u8 = 22 << 3;
const B32: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const B64URL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/// Length of a W-strkey: 43 raw bytes -> 69 base32 characters.
pub const W_STRKEY_LEN: usize = 69;

fn crc16_xmodem(bytes: &[u8]) -> u16 {
    let mut crc: u16 = 0;
    for &b in bytes {
        crc ^= (b as u16) << 8;
        for _ in 0..8 {
            crc = if crc & 0x8000 != 0 {
                (crc << 1) ^ 0x1021
            } else {
                crc << 1
            };
        }
    }
    crc
}

/// W-strkey for (contract id, mux id): base32(0xb0 || contract_id || id_be || crc16_le).
pub fn muxed_contract_strkey(contract_id: &[u8; 32], id: u64) -> [u8; W_STRKEY_LEN] {
    let mut raw = [0u8; 43];
    raw[0] = VERSION_MUXED_CONTRACT;
    raw[1..33].copy_from_slice(contract_id);
    raw[33..41].copy_from_slice(&id.to_be_bytes());
    let crc = crc16_xmodem(&raw[..41]);
    raw[41] = (crc & 0xff) as u8;
    raw[42] = (crc >> 8) as u8;

    let mut out = [0u8; W_STRKEY_LEN];
    let (mut acc, mut bits, mut o) = (0u32, 0u32, 0usize);
    for &b in raw.iter() {
        acc = (acc << 8) | b as u32;
        bits += 8;
        while bits >= 5 {
            out[o] = B32[((acc >> (bits - 5)) & 31) as usize];
            o += 1;
            bits -= 5;
        }
        acc &= (1 << bits) - 1;
    }
    if bits > 0 {
        out[o] = B32[((acc << (5 - bits)) & 31) as usize];
    }
    out
}

/// base64url without padding of a 32-byte value (43 characters), as WebAuthn encodes challenges.
pub fn b64url_32(input: &[u8; 32]) -> [u8; 43] {
    let mut out = [0u8; 43];
    let mut o = 0;
    let mut i = 0;
    while i + 3 <= 32 {
        let n = (input[i] as u32) << 16 | (input[i + 1] as u32) << 8 | input[i + 2] as u32;
        out[o] = B64URL[(n >> 18) as usize & 63];
        out[o + 1] = B64URL[(n >> 12) as usize & 63];
        out[o + 2] = B64URL[(n >> 6) as usize & 63];
        out[o + 3] = B64URL[n as usize & 63];
        i += 3;
        o += 4;
    }
    let n = (input[30] as u32) << 16 | (input[31] as u32) << 8;
    out[40] = B64URL[(n >> 18) as usize & 63];
    out[41] = B64URL[(n >> 12) as usize & 63];
    out[42] = B64URL[(n >> 6) as usize & 63];
    out
}

/// Calendar month index `year * 12 + (month - 1)` for a unix time in seconds (UTC, proleptic
/// Gregorian). Howard Hinnant's civil_from_days.
pub fn month_index(unix_seconds: u64) -> u32 {
    let z = (unix_seconds / 86_400) as i64 + 719_468;
    let era = z / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + if month <= 2 { 1 } else { 0 };
    (year * 12 + month - 1) as u32
}

pub fn contains(haystack: &[u8], needle: &[u8]) -> bool {
    !needle.is_empty() && haystack.windows(needle.len()).any(|w| w == needle)
}

#[cfg(test)]
mod tests {
    use super::*;

    // 2026-12-31T23:59:59Z and 2027-01-01T00:00:00Z
    const DEC_31_2026_END: u64 = 1_798_761_599;
    const JAN_1_2027: u64 = 1_798_761_600;

    #[test]
    fn month_index_rolls_over_year() {
        assert_eq!(month_index(DEC_31_2026_END), 2026 * 12 + 11);
        assert_eq!(month_index(JAN_1_2027), 2027 * 12);
        assert_eq!(month_index(0), 1970 * 12);
    }

    #[test]
    fn month_index_leap_day() {
        // 2028-02-29T12:00:00Z and 2028-03-01T00:00:00Z
        assert_eq!(month_index(1_835_438_400), 2028 * 12 + 1);
        assert_eq!(month_index(1_835_481_600), 2028 * 12 + 2);
    }

    #[test]
    fn b64url_matches_known_vector() {
        // 32 bytes 0x00..0x1f
        let mut v = [0u8; 32];
        for (i, b) in v.iter_mut().enumerate() {
            *b = i as u8;
        }
        assert_eq!(
            &b64url_32(&v),
            b"AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"
        );
    }

    #[test]
    fn contains_finds_substring() {
        assert!(contains(b"{\"type\":\"webauthn.get\"}", b"webauthn.get"));
        assert!(!contains(b"abc", b"abd"));
        assert!(!contains(b"abc", b""));
    }
}
