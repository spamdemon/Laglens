//! Small secrets kept on this PC: the Claude API key for Ask Kakusei and the
//! device key for Devices.
//!
//! On Windows each one is encrypted with DPAPI (CryptProtectData), so the file
//! is useless to anyone but this Windows account on this PC: copying it to
//! another PC or reading it as another user gets nothing. Other systems only
//! run Kakusei for development; there the file is plain text, readable by the
//! owner only.

use std::fs;
use std::path::{Path, PathBuf};

/// Names are fixed in code; this keeps a name from ever being a path.
fn check_name(name: &str) -> Result<(), String> {
    if !name.is_empty() && name.len() <= 40 && name.bytes().all(|b| b.is_ascii_lowercase() || b == b'-') {
        Ok(())
    } else {
        Err(format!("Bad secret name {name:?}"))
    }
}


fn path_in(dir: &Path, name: &str) -> Result<PathBuf, String> {
    check_name(name)?;
    Ok(dir.join(format!("{name}.bin")))
}

fn default_dir() -> Result<PathBuf, String> {
    Ok(crate::changes::data_dir().join("secrets"))
}

pub fn save(name: &str, value: &str) -> Result<(), String> {
    save_in(&default_dir()?, name, value)
}

pub fn load(name: &str) -> Option<String> {
    load_in(&default_dir().ok()?, name)
}

pub fn delete(name: &str) -> Result<(), String> {
    delete_in(&default_dir()?, name)
}

/// Encrypts bytes the way the saved keys are (DPAPI on Windows), for other
/// private files Kakusei keeps, like the auto clicker's recordings.
pub(crate) fn seal(data: &[u8]) -> Result<Vec<u8>, String> {
    protect(data)
}

/// Decrypts what [`seal`] made, on this PC and Windows account only.
pub(crate) fn unseal(data: &[u8]) -> Result<Vec<u8>, String> {
    unprotect(data)
}

/// Writes a file only its owner can read (where the system allows it).
pub(crate) fn write_owner_only(p: &Path, bytes: &[u8]) -> Result<(), String> {
    write_private(p, bytes)
}

pub(crate) fn save_in(dir: &Path, name: &str, value: &str) -> Result<(), String> {
    let p = path_in(dir, name)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Couldn't create {}: {e}", parent.display()))?;
    }
    let sealed = protect(value.as_bytes())?;
    let tmp = p.with_extension("tmp");
    write_private(&tmp, &sealed)?;
    fs::rename(&tmp, &p).map_err(|e| format!("Couldn't save {}: {e}", p.display()))
}

pub(crate) fn load_in(dir: &Path, name: &str) -> Option<String> {
    let bytes = fs::read(path_in(dir, name).ok()?).ok()?;
    String::from_utf8(unprotect(&bytes).ok()?).ok()
}

pub(crate) fn delete_in(dir: &Path, name: &str) -> Result<(), String> {
    let p = path_in(dir, name)?;
    match fs::remove_file(&p) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Couldn't delete {}: {e}", p.display())),
    }
}

#[cfg(unix)]
fn write_private(p: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    let mut f = fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(p)
        .map_err(|e| format!("Couldn't write {}: {e}", p.display()))?;
    f.write_all(bytes).map_err(|e| format!("Couldn't write {}: {e}", p.display()))
}

#[cfg(not(unix))]
fn write_private(p: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    fs::write(p, bytes).map_err(|e| format!("Couldn't write {}: {e}", p.display()))
}

#[cfg(windows)]
fn protect(data: &[u8]) -> Result<Vec<u8>, String> {
    dpapi::run(data, true)
}

#[cfg(windows)]
fn unprotect(data: &[u8]) -> Result<Vec<u8>, String> {
    dpapi::run(data, false)
}

#[cfg(not(windows))]
fn protect(data: &[u8]) -> Result<Vec<u8>, String> {
    Ok(data.to_vec())
}

#[cfg(not(windows))]
fn unprotect(data: &[u8]) -> Result<Vec<u8>, String> {
    Ok(data.to_vec())
}

#[cfg(windows)]
mod dpapi {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    /// Ties the blobs to Kakusei, so other apps calling DPAPI as the same
    /// user can't decrypt them by accident.
    const ENTROPY: &[u8] = b"Kakusei secret v1";

    pub fn run(data: &[u8], seal: bool) -> Result<Vec<u8>, String> {
        let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
        let entropy = CRYPT_INTEGER_BLOB { cbData: ENTROPY.len() as u32, pbData: ENTROPY.as_ptr() as *mut u8 };
        let mut out = CRYPT_INTEGER_BLOB::default();
        // SAFETY: the input blobs point at live slices that DPAPI only reads;
        // the output buffer is allocated by DPAPI, copied, then freed with LocalFree.
        unsafe {
            let r = if seal {
                CryptProtectData(&input, PCWSTR::null(), Some(&entropy), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
            } else {
                CryptUnprotectData(&input, None, Some(&entropy), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
            };
            r.map_err(|e| format!("Windows couldn't {} the saved key: {e}", if seal { "encrypt" } else { "decrypt" }))?;
            let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
            LocalFree(Some(HLOCAL(out.pbData as _)));
            Ok(bytes)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_cannot_be_paths() {
        assert!(check_name("anthropic-api-key").is_ok());
        for bad in ["", "../x", "a/b", "A", "key.bin", "a b"] {
            assert!(check_name(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn save_load_delete() {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path().join("secrets");
        assert_eq!(load_in(&d, "test-secret"), None);
        save_in(&d, "test-secret", "sk-test-123").unwrap();
        assert_eq!(load_in(&d, "test-secret").as_deref(), Some("sk-test-123"));
        save_in(&d, "test-secret", "changed").unwrap();
        assert_eq!(load_in(&d, "test-secret").as_deref(), Some("changed"));
        delete_in(&d, "test-secret").unwrap();
        delete_in(&d, "test-secret").unwrap();
        assert_eq!(load_in(&d, "test-secret"), None);
    }
}
