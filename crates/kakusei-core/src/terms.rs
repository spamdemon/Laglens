//! Kakusei's Terms of Use and Privacy notice (TERMS.md, PRIVACY.md): which
//! version the person using this PC agreed to, and when. Kakusei asks once,
//! and again only when `VERSION` goes up because the terms changed.

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::changes::{data_dir, now_unix};

/// The version at the top of TERMS.md and PRIVACY.md. Raise it (and the
/// date in both) whenever either changes, so everyone is asked again.
pub const VERSION: u32 = 2;
/// The date at the top of both.
pub const DATE: &str = "16 December 2026";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Agreement {
    pub version: u32,
    /// When, in Unix seconds.
    pub at: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TermsStatus {
    pub version: u32,
    pub date: String,
    /// The version agreed to before, if any.
    pub agreed: Option<u32>,
    /// Kakusei asks before it does anything else.
    pub needed: bool,
}

fn path() -> PathBuf {
    data_dir().join("terms.json")
}

fn agreement() -> Option<Agreement> {
    fs::read(path()).ok().and_then(|b| serde_json::from_slice(&b).ok())
}

pub fn status() -> TermsStatus {
    let agreed = agreement().map(|a| a.version);
    TermsStatus { version: VERSION, date: DATE.into(), agreed, needed: agreed.is_none_or(|v| v < VERSION) }
}

/// Records that the terms at `version` were agreed to just now. Refuses a
/// version that isn't the current one (the page showed older terms).
pub fn agree(version: u32) -> Result<TermsStatus, String> {
    if version != VERSION {
        return Err("The terms changed while they were open. Read the new ones, then agree.".into());
    }
    let p = path();
    if let Some(dir) = p.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("Couldn't save that you agreed: {e}"))?;
    }
    let tmp = p.with_extension("json.tmp");
    let text = serde_json::to_vec_pretty(&Agreement { version, at: now_unix() }).map_err(|e| e.to_string())?;
    fs::write(&tmp, text).and_then(|_| fs::rename(&tmp, &p)).map_err(|e| format!("Couldn't save that you agreed: {e}"))?;
    Ok(status())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asked_once_and_again_when_the_terms_change() {
        crate::changes::tests::with_temp_data_dir(|| {
            let s = status();
            assert!(s.needed && s.agreed.is_none());
            assert!(agree(VERSION + 1).is_err());
            assert!(status().needed);
            let s = agree(VERSION).unwrap();
            assert!(!s.needed);
            assert_eq!(s.agreed, Some(VERSION));
            assert!(!status().needed);
            // Agreed to an older version: asked again.
            fs::write(path(), r#"{"version":0,"at":1}"#).unwrap();
            assert!(status().needed);
            // A damaged file asks again rather than counting as agreed.
            fs::write(path(), "not json").unwrap();
            assert!(status().needed);
        });
    }

    #[test]
    fn the_documents_carry_this_version_and_date() {
        for doc in [include_str!("../../../TERMS.md"), include_str!("../../../PRIVACY.md")] {
            assert!(doc.contains(&format!("**Version {VERSION} · {DATE}**")), "update the version and date at the top");
        }
        // The installer's license page names the same version.
        let installer = include_str!("../../../src-tauri/windows/installer-license.txt");
        assert!(installer.contains(&format!("(version {VERSION}, {DATE})")), "update the installer's license page");
    }
}
