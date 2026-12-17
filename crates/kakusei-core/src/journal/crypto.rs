//! The journal's locks: Argon2id to turn a password into a key, and
//! ChaCha20-Poly1305 to seal things with it (any change to a sealed thing
//! makes it fail to open).

use base64::Engine;
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, CHACHA20_POLY1305, NONCE_LEN};
use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
pub const RECOVERY_BYTES: usize = 20;

pub(super) fn b64e(b: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(b)
}
pub(super) fn b64d(s: &str) -> Option<Vec<u8>> {
    base64::engine::general_purpose::STANDARD.decode(s).ok()
}

fn fill(buf: &mut [u8]) -> Result<(), String> {
    SystemRandom::new().fill(buf).map_err(|_| "Couldn't make a random key.".to_string())
}

pub fn random_key() -> Result<Zeroizing<[u8; 32]>, String> {
    let mut k = Zeroizing::new([0u8; 32]);
    fill(k.as_mut())?;
    Ok(k)
}

pub fn random_recovery() -> Result<Zeroizing<[u8; RECOVERY_BYTES]>, String> {
    let mut k = Zeroizing::new([0u8; RECOVERY_BYTES]);
    fill(k.as_mut())?;
    Ok(k)
}

/// How a password became a key: Argon2id with these costs and this salt.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Kdf {
    /// Memory, KiB.
    pub m: u32,
    /// Passes.
    pub t: u32,
    /// Lanes.
    pub p: u32,
    pub salt: String,
}

#[cfg(not(test))]
const COST: (u32, u32, u32) = (64 * 1024, 3, 1);
// Tests make many keys; the real costs would make them slow.
#[cfg(test)]
const COST: (u32, u32, u32) = (1024, 1, 1);

impl Kdf {
    pub fn new() -> Result<Kdf, String> {
        let mut salt = [0u8; 16];
        fill(&mut salt)?;
        Ok(Kdf { m: COST.0, t: COST.1, p: COST.2, salt: b64e(&salt) })
    }

    pub fn derive(&self, secret: &[u8]) -> Result<Zeroizing<[u8; 32]>, String> {
        // A file could ask for anything; refuse costs no real journal has.
        let bad = || "That journal file is damaged.".to_string();
        if !(1024..=1024 * 1024).contains(&self.m) || !(1..=10).contains(&self.t) || !(1..=4).contains(&self.p) {
            return Err(bad());
        }
        let salt = b64d(&self.salt).filter(|s| (16..=64).contains(&s.len())).ok_or_else(bad)?;
        let params = argon2::Params::new(self.m, self.t, self.p, Some(32)).map_err(|_| bad())?;
        let a = argon2::Argon2::new(argon2::Algorithm::Argon2id, argon2::Version::V0x13, params);
        let mut out = Zeroizing::new([0u8; 32]);
        a.hash_password_into(secret, &salt, out.as_mut()).map_err(|_| "Couldn't make the journal's key (not enough memory?).".to_string())?;
        Ok(out)
    }
}

/// Something sealed: readable and unchanged only with the right key.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Sealed {
    pub nonce: String,
    pub data: String,
}

fn aead(key: &[u8; 32]) -> LessSafeKey {
    LessSafeKey::new(UnboundKey::new(&CHACHA20_POLY1305, key).expect("32-byte key"))
}

fn aad(purpose: &str) -> String {
    format!("kakusei-journal/1/{purpose}")
}

pub fn seal(key: &[u8; 32], purpose: &str, plain: &[u8]) -> Result<Sealed, String> {
    let mut n = [0u8; NONCE_LEN];
    fill(&mut n)?;
    let mut buf = plain.to_vec();
    let r = aead(key).seal_in_place_append_tag(Nonce::assume_unique_for_key(n), Aad::from(aad(purpose).as_bytes()), &mut buf);
    let out = r.map(|_| Sealed { nonce: b64e(&n), data: b64e(&buf) }).map_err(|_| "Couldn't encrypt the journal.".to_string());
    zeroize::Zeroize::zeroize(&mut buf);
    out
}

/// None when the key is wrong or anything sealed was changed.
pub fn open(key: &[u8; 32], purpose: &str, s: &Sealed) -> Option<Zeroizing<Vec<u8>>> {
    let n: [u8; NONCE_LEN] = b64d(&s.nonce)?.try_into().ok()?;
    let mut buf = Zeroizing::new(b64d(&s.data)?);
    let len = aead(key).open_in_place(Nonce::assume_unique_for_key(n), Aad::from(aad(purpose).as_bytes()), &mut buf).ok()?.len();
    buf.truncate(len);
    Some(buf)
}

/// `XXXX-XXXX-…`: 8 groups of 4 (Crockford base32, no I, L, O or U).
pub fn format_recovery_key(k: &[u8; RECOVERY_BYTES]) -> String {
    let mut chars = Vec::with_capacity(32);
    let mut bits: u64 = 0;
    let mut nbits = 0;
    for &b in k {
        bits = (bits << 8) | u64::from(b);
        nbits += 8;
        while nbits >= 5 {
            nbits -= 5;
            chars.push(ALPHABET[((bits >> nbits) & 31) as usize]);
        }
        bits &= (1 << nbits) - 1;
    }
    chars.chunks(4).map(|g| String::from_utf8_lossy(g).into_owned()).collect::<Vec<_>>().join("-")
}

/// Any case, spaces or dashes, and the usual mix-ups (O for 0, I or L for 1).
pub fn parse_recovery_key(text: &str) -> Option<Zeroizing<[u8; RECOVERY_BYTES]>> {
    let s = Zeroizing::new(text.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_ascii_uppercase());
    if s.len() != 32 {
        return None;
    }
    let mut bits: u64 = 0;
    let mut nbits = 0;
    let mut out = Zeroizing::new([0u8; RECOVERY_BYTES]);
    let mut i = 0;
    for c in s.bytes() {
        let c = match c {
            b'O' => b'0',
            b'I' | b'L' => b'1',
            c => c,
        };
        let v = ALPHABET.iter().position(|&a| a == c)? as u64;
        bits = (bits << 5) | v;
        nbits += 5;
        if nbits >= 8 {
            nbits -= 8;
            out[i] = (bits >> nbits) as u8;
            i += 1;
            bits &= (1 << nbits) - 1;
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sealing_round_trips_and_notices_changes() {
        let k = random_key().unwrap();
        let s = seal(&k, "book", b"hello").unwrap();
        assert_eq!(open(&k, "book", &s).unwrap().as_slice(), b"hello");
        assert!(open(&k, "password", &s).is_none(), "sealed for another purpose");
        assert!(open(&random_key().unwrap(), "book", &s).is_none(), "another key");
        let mut bad = s.clone();
        let mut d = b64d(&bad.data).unwrap();
        d[0] ^= 1;
        bad.data = b64e(&d);
        assert!(open(&k, "book", &bad).is_none(), "changed");
    }

    #[test]
    fn recovery_keys_read_back() {
        let k = random_recovery().unwrap();
        let text = format_recovery_key(&k);
        assert_eq!(text.len(), 39);
        assert_eq!(parse_recovery_key(&text).unwrap().as_slice(), k.as_slice());
        assert_eq!(parse_recovery_key(&text.to_lowercase().replace('-', "  ")).unwrap().as_slice(), k.as_slice());
        assert!(parse_recovery_key("UUUU-UUUU-UUUU-UUUU-UUUU-UUUU-UUUU-UUUU").is_none());
        assert!(parse_recovery_key("short").is_none());
    }

    #[test]
    fn keys_from_passwords() {
        let kdf = Kdf::new().unwrap();
        assert_eq!(*kdf.derive(b"pw").unwrap(), *kdf.derive(b"pw").unwrap());
        assert_ne!(*kdf.derive(b"pw").unwrap(), *kdf.derive(b"pw2").unwrap());
        assert_ne!(*kdf.derive(b"pw").unwrap(), *Kdf::new().unwrap().derive(b"pw").unwrap(), "a new salt");
        assert!(Kdf { m: u32::MAX, ..kdf.clone() }.derive(b"pw").is_err());
        assert!(Kdf { t: 0, ..kdf.clone() }.derive(b"pw").is_err());
        assert!(Kdf { salt: "AAAA".into(), ..kdf }.derive(b"pw").is_err());
    }
}
