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
    /// REG_SZ: UTF-16LE with a terminating NUL.
    pub fn string(text: &str) -> Self {
        let mut bytes: Vec<u8> = text.encode_utf16().chain(std::iter::once(0)).flat_map(u16::to_le_bytes).collect();
        bytes.shrink_to_fit();
        RawRegValue { vtype: 1, bytes }
    }
    /// The text of a REG_SZ / REG_EXPAND_SZ value.
    pub fn as_string(&self) -> Option<String> {
        if self.vtype != 1 && self.vtype != 2 {
            return None;
        }
        let units: Vec<u16> = self.bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        let end = units.iter().position(|u| *u == 0).unwrap_or(units.len());
        String::from_utf16(&units[..end]).ok()
    }
}

/// Where Task Manager keeps a startup entry's on/off switch (always HKCU).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartupApproval {
    pub hkcu_path: String,
    pub value_name: String,
}

/// Windows settings changed through SystemParametersInfo, which applies
/// them at once (writing the registry behind Windows' back only takes
/// effect at the next sign-in).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SystemSetting {
    /// Mouse "Enhance pointer precision": [threshold 1, threshold 2, on].
    /// Windows' default is [6, 10, 1]; off is [0, 0, 0].
    MouseAcceleration,
    /// Settings → Accessibility → Visual effects → Animation effects: [1] or [0].
    Animations,
    /// The flags of Sticky Keys, Filter Keys and Toggle Keys, in that order.
    /// Bit 0x4 is each one's keyboard shortcut (Shift five times, holding
    /// right Shift, holding Num Lock); bit 0x1 is the feature itself.
    KeyShortcuts,
}

/// The keyboard-shortcut bit in each of `SystemSetting::KeyShortcuts`' flags.
pub const KEY_SHORTCUT_BIT: i32 = 0x4;
/// The "feature is on" bit in each of them.
#[cfg_attr(not(windows), allow(dead_code))]
pub const KEY_FEATURE_ON_BIT: i32 = 0x1;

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
