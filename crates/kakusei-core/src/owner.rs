//! Admin mode: one admin password, chosen by Kakusei's owner.
//!
//! The built-in emulator, cheats, mods, creatures and the save editor unlock
//! only with the owner's admin password. The owner (whoever publishes
//! Kakusei) makes an owner code from it with `make_code`, puts the code in the
//! KAKUSEI_OWNER_HASH secret of their GitHub repository, and every copy built
//! from then on has it built in. The code is an Argon2id hash: the password
//! itself is in no file, no copy and no log. Installing Kakusei doesn't make
//! anyone an admin; knowing the owner's password does, so the owner decides
//! who that is. A copy built without a code has admin mode off.
//!
//! What it can't promise: the source is open (MIT), so someone who builds
//! Kakusei themselves can leave the lock out of their own copy; and the code
//! ships inside Kakusei.exe, where a short password could be guessed from it
//! offline. Hence a long one, and slow hashing.
//!
//! Family controls keep their own password, chosen by the parent on that PC,
//! and the Journal keeps its own: the owner's password opens neither.

use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Built in at compile time (release.yml passes the repository's secret).
const BUILT_IN: Option<&str> = option_env!("KAKUSEI_OWNER_HASH");

pub const MIN_PASSWORD: usize = 10;
const MAX_FAILURES: u32 = 5;
const LOCKOUT: Duration = Duration::from_secs(60);

pub const NOT_SET: &str =
    "Admin mode isn't set up in this copy of Kakusei. It unlocks only with the owner's admin password, and this copy was built without one.";
pub const WRONG: &str = "That's not the admin password.";

/// The setting for owner codes Kakusei makes: 64 MiB and 3 passes, so each
/// guess at a copied code costs real time and memory.
const MEMORY_KIB: u32 = 64 * 1024;
const PASSES: u32 = 3;

#[cfg(test)]
thread_local! {
    /// Lets a test stand in for the built-in code (Some(None) = no code).
    static TEST_CODE: std::cell::RefCell<Option<Option<String>>> = const { std::cell::RefCell::new(None) };
}

#[cfg(test)]
pub(crate) fn set_code_for_test(code: Option<&str>) {
    TEST_CODE.with(|c| *c.borrow_mut() = Some(code.map(str::to_string)));
}

fn code() -> Option<String> {
    #[cfg(test)]
    if let Some(c) = TEST_CODE.with(|c| c.borrow().clone()) {
        return c;
    }
    BUILT_IN.map(str::trim).filter(|c| !c.is_empty()).map(str::to_string)
}

/// The code, when it's a well-formed Argon2id hash.
fn parsed(code: &str) -> Option<argon2::password_hash::PasswordHash<'_>> {
    argon2::password_hash::PasswordHash::new(code).ok().filter(|h| h.algorithm.as_str() == "argon2id")
}

/// This copy has the owner's admin password built in.
pub fn is_set() -> bool {
    code().as_deref().and_then(parsed).is_some()
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnerStatus {
    /// This copy has the owner's admin password built in.
    pub built_in: bool,
    pub min_password: usize,
}

pub fn status() -> OwnerStatus {
    OwnerStatus { built_in: is_set(), min_password: MIN_PASSWORD }
}

static FAILURES: Mutex<(u32, Option<Instant>)> = Mutex::new((0, None));

/// Checks the owner's admin password, slowing down guessing after a few wrong tries.
pub fn check(password: &str) -> Result<(), String> {
    use argon2::password_hash::PasswordVerifier;
    let code = code().ok_or(NOT_SET)?;
    let hash = parsed(&code).ok_or(NOT_SET)?;
    let mut f = FAILURES.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(until) = f.1 {
        if Instant::now() < until {
            let secs = until.saturating_duration_since(Instant::now()).as_secs() + 1;
            return Err(format!("Too many wrong passwords. Try again in {secs} seconds."));
        }
        f.1 = None;
    }
    if argon2::Argon2::default().verify_password(password.as_bytes(), &hash).is_ok() {
        *f = (0, None);
        Ok(())
    } else {
        f.0 += 1;
        if f.0 >= MAX_FAILURES {
            *f = (0, Some(Instant::now() + LOCKOUT));
        }
        Err(WRONG.into())
    }
}

pub fn check_new_password(pw: &str) -> Result<(), String> {
    if pw.chars().count() < MIN_PASSWORD {
        return Err(format!("Use at least {MIN_PASSWORD} characters for the admin password: a few random words work well."));
    }
    if pw.trim() != pw {
        return Err("The admin password can't start or end with a space.".into());
    }
    Ok(())
}

/// Makes an owner code for a new admin password. Kakusei keeps neither: the
/// owner puts the code in their repository's KAKUSEI_OWNER_HASH secret.
pub fn make_code(password: &str) -> Result<String, String> {
    use argon2::password_hash::{PasswordHasher, SaltString};
    check_new_password(password)?;
    let params = argon2::Params::new(MEMORY_KIB, PASSES, 1, None).map_err(|e| e.to_string())?;
    let a = argon2::Argon2::new(argon2::Algorithm::Argon2id, argon2::Version::V0x13, params);
    let salt = SaltString::encode_b64(uuid::Uuid::new_v4().as_bytes()).map_err(|e| e.to_string())?;
    a.hash_password(password.as_bytes(), &salt).map(|h| h.to_string()).map_err(|e| format!("Couldn't make the code: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Run with KAKUSEI_OWNER_HASH set at build time, as release.yml does:
    /// `KAKUSEI_OWNER_HASH='$argon2id$...' cargo test -p kakusei-core -- --ignored owner::`
    #[test]
    #[ignore]
    fn the_code_set_at_build_time_is_built_in() {
        assert!(BUILT_IN.map(str::trim).and_then(parsed).is_some(), "build with KAKUSEI_OWNER_HASH set to an owner code");
        assert!(is_set());
    }

    #[test]
    fn without_a_code_admin_mode_is_off() {
        set_code_for_test(None);
        assert!(!is_set());
        assert_eq!(check("anything at all").unwrap_err(), NOT_SET);
        // A code that isn't an Argon2id hash counts as none.
        set_code_for_test(Some("letmein"));
        assert!(!is_set());
        assert_eq!(check("letmein").unwrap_err(), NOT_SET);
    }

    #[test]
    fn the_owner_code_opens_with_its_password_only() {
        assert!(make_code("too short").is_err());
        assert!(make_code(" spaced out words ").is_err());
        let code = make_code("blue kettle orbit 42").unwrap();
        assert!(code.starts_with("$argon2id$v=19$m=65536,t=3,p=1$"), "{code}");
        assert!(!code.contains("kettle"));
        // Two codes for the same password differ (their own salt).
        assert_ne!(code, make_code("blue kettle orbit 42").unwrap());

        set_code_for_test(Some(&code));
        assert!(is_set());
        assert!(check("blue kettle orbit 42").is_ok());
        assert_eq!(check("blue kettle orbit 41").unwrap_err(), WRONG);
        // A family password or any other one doesn't open it.
        assert_eq!(check("").unwrap_err(), WRONG);

        // Wrong tries slow guessing down (in the same test: the count is shared).
        // A cheap code, so the test is quick; the setting comes from the code.
        use argon2::password_hash::{PasswordHasher, SaltString};
        let salt = SaltString::encode_b64(b"0123456789abcdef").unwrap();
        let cheap = argon2::Argon2::default().hash_password(b"right password", &salt).unwrap().to_string();
        set_code_for_test(Some(&cheap));
        *FAILURES.lock().unwrap() = (0, None);
        for _ in 0..MAX_FAILURES {
            assert_eq!(check("wrong").unwrap_err(), WRONG);
        }
        assert!(check("right password").unwrap_err().starts_with("Too many wrong passwords"));
        *FAILURES.lock().unwrap() = (0, None);
        assert!(check("right password").is_ok());
    }
}
