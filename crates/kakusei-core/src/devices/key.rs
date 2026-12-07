//! The device key, and sealing check-ins with it.
//!
//! A device key is 20 random bytes written as `KKS-XXXX-XXXX-…` (Crockford
//! base32: no I, L, O or U, so it is easy to read out and type). Every check-in
//! is encrypted and authenticated with ChaCha20-Poly1305 under a key derived
//! from it, so the shared folder is unreadable without the key and nobody
//! without it can add or alter a device.

use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, CHACHA20_POLY1305, NONCE_LEN};
use ring::hmac;
use ring::rand::{SecureRandom, SystemRandom};
use sha2::{Digest, Sha256};

const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
pub const KEY_BYTES: usize = 20;

#[derive(Clone, PartialEq, Eq)]
pub struct DeviceKey([u8; KEY_BYTES]);

impl std::fmt::Debug for DeviceKey {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "DeviceKey({})", self.fingerprint())
    }
}

impl DeviceKey {
    pub fn generate() -> Result<DeviceKey, String> {
        let mut b = [0u8; KEY_BYTES];
        SystemRandom::new().fill(&mut b).map_err(|_| "Couldn't make a random key.".to_string())?;
        Ok(DeviceKey(b))
    }

    /// Accepts any case, spaces or dashes, with or without `KKS`, and the
    /// usual mix-ups (O for 0, I or L for 1).
    pub fn parse(text: &str) -> Result<DeviceKey, String> {
        let mut s: String = text.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_ascii_uppercase();
        if s.len() == 35 && s.starts_with("KKS") {
            s.drain(..3);
        }
        if s.len() != 32 {
            return Err("That isn't a complete device key. It looks like KKS- followed by 8 groups of 4 letters and numbers.".into());
        }
        let mut bits: u64 = 0;
        let mut nbits = 0;
        let mut out = Vec::with_capacity(KEY_BYTES);
        for c in s.bytes() {
            let c = match c {
                b'O' => b'0',
                b'I' | b'L' => b'1',
                c => c,
            };
            let v = ALPHABET.iter().position(|&a| a == c).ok_or("That device key has a letter that can't be in a key (U).")? as u64;
            bits = (bits << 5) | v;
            nbits += 5;
            if nbits >= 8 {
                nbits -= 8;
                out.push((bits >> nbits) as u8);
                bits &= (1 << nbits) - 1;
            }
        }
        let arr: [u8; KEY_BYTES] = out.try_into().map_err(|_| "That device key is the wrong length.".to_string())?;
        Ok(DeviceKey(arr))
    }

    pub fn to_text(&self) -> String {
        let mut chars = Vec::with_capacity(32);
        let mut bits: u64 = 0;
        let mut nbits = 0;
        for &b in &self.0 {
            bits = (bits << 8) | b as u64;
            nbits += 8;
            while nbits >= 5 {
                nbits -= 5;
                chars.push(ALPHABET[((bits >> nbits) & 31) as usize]);
            }
            bits &= (1 << nbits) - 1;
        }
        let groups: Vec<String> = chars.chunks(4).map(|g| String::from_utf8_lossy(g).into_owned()).collect();
        format!("KKS-{}", groups.join("-"))
    }

    /// Short code to compare keys between devices without showing them.
    pub fn fingerprint(&self) -> String {
        let mut h = Sha256::new();
        h.update(b"kakusei device key fingerprint");
        h.update(self.0);
        let d = h.finalize();
        format!("{:02X}{:02X}-{:02X}{:02X}", d[0], d[1], d[2], d[3])
    }

    fn cipher(&self) -> LessSafeKey {
        let k = hmac::sign(&hmac::Key::new(hmac::HMAC_SHA256, &self.0), b"kakusei devices v1 encryption");
        LessSafeKey::new(UnboundKey::new(&CHACHA20_POLY1305, k.as_ref()).expect("32-byte key"))
    }

    /// Encrypts `plain` for the device `id`. Returns (nonce, ciphertext+tag) as hex.
    pub fn seal(&self, id: &str, plain: &[u8]) -> Result<(String, String), String> {
        let mut nonce = [0u8; NONCE_LEN];
        SystemRandom::new().fill(&mut nonce).map_err(|_| "Couldn't make a random nonce.".to_string())?;
        let mut buf = plain.to_vec();
        self.cipher()
            .seal_in_place_append_tag(Nonce::assume_unique_for_key(nonce), Aad::from(aad(id)), &mut buf)
            .map_err(|_| "Couldn't encrypt the check-in.".to_string())?;
        Ok((hex(&nonce), hex(&buf)))
    }

    /// None if the data wasn't sealed with this key for this device id, or was altered.
    pub fn open(&self, id: &str, nonce_hex: &str, data_hex: &str) -> Option<Vec<u8>> {
        let nonce: [u8; NONCE_LEN] = unhex(nonce_hex)?.try_into().ok()?;
        let mut buf = unhex(data_hex)?;
        let plain = self.cipher().open_in_place(Nonce::assume_unique_for_key(nonce), Aad::from(aad(id)), &mut buf).ok()?;
        Some(plain.to_vec())
    }
}

fn aad(id: &str) -> Vec<u8> {
    format!("kakusei-device-v1:{id}").into_bytes()
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn unhex(s: &str) -> Option<Vec<u8>> {
    if !s.len().is_multiple_of(2) {
        return None;
    }
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_round_trip_and_forgiving_input() {
        for _ in 0..50 {
            let k = DeviceKey::generate().unwrap();
            let t = k.to_text();
            assert_eq!(t.len(), 4 + 32 + 7);
            assert!(t.starts_with("KKS-"));
            assert_eq!(DeviceKey::parse(&t).unwrap(), k);
            assert_eq!(DeviceKey::parse(&t.to_lowercase().replace('-', " ")).unwrap(), k);
            assert_eq!(DeviceKey::parse(&t[4..]).unwrap(), k);
        }
        let k = DeviceKey::parse("KKS-0000-1111-0000-1111-0000-1111-0000-1111").unwrap();
        assert_eq!(DeviceKey::parse("kks-oooo-iiii-0000-llll-0000-1111-0000-1111").unwrap(), k);
        assert!(DeviceKey::parse("KKS-0000-1111").is_err());
        assert!(DeviceKey::parse("KKS-UUUU-1111-0000-1111-0000-1111-0000-1111").is_err());
        assert!(DeviceKey::parse("").is_err());
    }

    #[test]
    fn seal_open_and_tamper() {
        let k = DeviceKey::generate().unwrap();
        let other = DeviceKey::generate().unwrap();
        let (n, d) = k.seal("dev1", b"hello").unwrap();
        assert_eq!(k.open("dev1", &n, &d).unwrap(), b"hello");
        assert!(other.open("dev1", &n, &d).is_none(), "wrong key");
        assert!(k.open("dev2", &n, &d).is_none(), "bound to the device id");
        let mut bad = d.clone().into_bytes();
        bad[0] = if bad[0] == b'0' { b'1' } else { b'0' };
        assert!(k.open("dev1", &n, std::str::from_utf8(&bad).unwrap()).is_none(), "altered");
        assert!(k.open("dev1", "zz", &d).is_none());
        let (n2, _) = k.seal("dev1", b"hello").unwrap();
        assert_ne!(n, n2, "fresh nonce each time");
        assert_ne!(k.fingerprint(), other.fingerprint());
        assert!(!format!("{k:?}").contains(&k.to_text()), "Debug doesn't print the key");
    }
}
