//! Thin wrappers over the operating system.
//!
//! Every function that *changes* the machine lives in this module, so it can
//! be audited in one place. Registry writes are limited to HKEY_CURRENT_USER:
//! Kakusei never needs admin rights and never touches machine-wide keys.
//! Non-Windows builds get stubs that refuse to act.

use serde::{Deserialize, Serialize};

/// A registry value captured exactly as it was, so it can be put back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawRegValue {
    /// REG_* type number (4 = DWORD, 3 = BINARY, ...).
    pub vtype: u32,
    pub bytes: Vec<u8>,
}

impl RawRegValue {
    pub fn dword(v: u32) -> Self {
        RawRegValue { vtype: 4, bytes: v.to_le_bytes().to_vec() }
    }
    pub fn binary(bytes: Vec<u8>) -> Self {
        RawRegValue { vtype: 3, bytes }
    }
}

/// Where Task Manager keeps a startup entry's on/off switch (always HKCU).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartupApproval {
    pub hkcu_path: String,
    pub value_name: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DisplayMode {
    pub width: u32,
    pub height: u32,
    pub hz: u32,
}

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use self::windows::*;

#[cfg(not(windows))]
mod other;
#[cfg(not(windows))]
pub use self::other::*;
