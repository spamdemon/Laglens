//! The background check-in: a normal Windows scheduled task in the user's
//! own account, named so it's easy to find in Task Scheduler. It runs
//! `Kakusei.exe --checkin`, which checks in and exits without opening a window.

use serde::Serialize;

pub const TASK_NAME: &str = "Kakusei device check-in";

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskState {
    /// False where there are no scheduled tasks (not Windows).
    pub supported: bool,
    pub registered: bool,
    /// The task runs a Kakusei.exe that isn't this one (it was moved or updated
    /// from another folder).
    pub points_elsewhere: bool,
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

/// Task Scheduler XML. Runs every `minutes` as the signed-in user, on battery
/// too (the default would skip laptops on battery), and catches up after sleep.
pub fn task_xml(exe: &str, minutes: u32) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Kakusei: reports this device to your device list. Turn it off in Kakusei, Devices, Stop tracking this device.</Description>
  </RegistrationInfo>
  <Triggers>
    <TimeTrigger>
      <Repetition>
        <Interval>PT{minutes}M</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
      <StartBoundary>2026-01-01T00:00:00</StartBoundary>
      <Enabled>true</Enabled>
    </TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <ExecutionTimeLimit>PT5M</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>{}</Command>
      <Arguments>--checkin</Arguments>
    </Exec>
  </Actions>
</Task>
"#,
        xml_escape(exe)
    )
}

/// The Kakusei.exe a task XML runs.
pub fn command_in(xml: &str) -> Option<String> {
    let start = xml.find("<Command>")? + "<Command>".len();
    let end = start + xml[start..].find("</Command>")?;
    let raw = xml[start..end].trim().trim_matches('"');
    Some(raw.replace("&quot;", "\"").replace("&apos;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&"))
}

#[cfg(windows)]
mod imp {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    use super::*;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    fn schtasks() -> Command {
        let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let mut c = Command::new(format!(r"{root}\System32\schtasks.exe"));
        c.creation_flags(CREATE_NO_WINDOW);
        c
    }

    fn decode(bytes: &[u8]) -> String {
        if bytes.len() >= 2 && (bytes[..2] == [0xFF, 0xFE] || bytes.iter().skip(1).step_by(2).take(32).all(|&b| b == 0)) {
            let start = if bytes[..2] == [0xFF, 0xFE] { 2 } else { 0 };
            let units: Vec<u16> = bytes[start..].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
            String::from_utf16_lossy(&units)
        } else {
            String::from_utf8_lossy(bytes).into_owned()
        }
    }

    pub fn register(exe: &str, minutes: u32) -> Result<(), String> {
        let xml = task_xml(exe, minutes);
        let path = std::env::temp_dir().join(format!("kakusei-task-{}.xml", std::process::id()));
        let mut bytes = vec![0xFF, 0xFE];
        for u in xml.encode_utf16() {
            bytes.extend_from_slice(&u.to_le_bytes());
        }
        std::fs::write(&path, bytes).map_err(|e| format!("Couldn't write the task file: {e}"))?;
        let out = schtasks().args(["/Create", "/F", "/TN", TASK_NAME, "/XML"]).arg(&path).output();
        let _ = std::fs::remove_file(&path);
        let out = out.map_err(|e| format!("Couldn't run Task Scheduler: {e}"))?;
        if out.status.success() {
            Ok(())
        } else {
            let msg = decode(&out.stderr);
            Err(format!("Windows didn't accept the background check-in: {}", msg.trim()))
        }
    }

    pub fn unregister() -> Result<(), String> {
        if !state(None).registered {
            return Ok(());
        }
        let out = schtasks()
            .args(["/Delete", "/F", "/TN", TASK_NAME])
            .output()
            .map_err(|e| format!("Couldn't run Task Scheduler: {e}"))?;
        if out.status.success() {
            Ok(())
        } else {
            Err(format!("Couldn't remove the background check-in: {}", decode(&out.stderr).trim()))
        }
    }

    pub fn state(exe: Option<&str>) -> TaskState {
        let out = schtasks().args(["/Query", "/TN", TASK_NAME, "/XML"]).output();
        let Ok(out) = out else { return TaskState { supported: true, registered: false, points_elsewhere: false } };
        if !out.status.success() {
            return TaskState { supported: true, registered: false, points_elsewhere: false };
        }
        let xml = decode(&out.stdout);
        let points_elsewhere = match (exe, command_in(&xml)) {
            (Some(exe), Some(cmd)) => !cmd.eq_ignore_ascii_case(exe),
            _ => false,
        };
        TaskState { supported: true, registered: true, points_elsewhere }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::*;

    pub fn register(_exe: &str, _minutes: u32) -> Result<(), String> {
        Ok(())
    }

    pub fn unregister() -> Result<(), String> {
        Ok(())
    }

    pub fn state(_exe: Option<&str>) -> TaskState {
        TaskState { supported: false, registered: false, points_elsewhere: false }
    }
}

pub use imp::{register, state, unregister};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn xml_escapes_the_path_and_reads_it_back() {
        let exe = r#"C:\Users\Tom & Jerry\Apps\<Kakusei>\Kakusei.exe"#;
        let xml = task_xml(exe, 30);
        assert!(xml.contains("PT30M"));
        assert!(xml.contains("<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>"));
        assert!(xml.contains("Tom &amp; Jerry"));
        assert!(!xml.contains("<Kakusei>"));
        assert_eq!(command_in(&xml).as_deref(), Some(exe));
        assert_eq!(command_in("<Command>\"C:\\K.exe\"</Command>").as_deref(), Some("C:\\K.exe"));
        assert_eq!(command_in("<Task/>"), None);
    }
}
