//! Roblox stay-awake (醒): Roblox disconnects a player after 20 minutes
//! without input. Kakusei notices Roblox's windows, and when one has had no
//! input for a while, gives it a tiny one: a hair of mouse movement or a jump.
//!
//! Roblox only hears input while it's the window in front. When it's behind
//! another window, Kakusei waits for a pause in what the user is doing (so it
//! never takes their typing), brings Roblox forward for a moment, nudges it and
//! puts their window back; past 19 quiet minutes it goes anyway, so the kick
//! never comes first.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

/// Roblox's idle kick.
pub const KICK_MS: u64 = 20 * 60_000;
/// Past this, a nudge doesn't wait for a pause any more.
pub const FORCE_MS: u64 = 19 * 60_000;
/// A pause in the user's input this long is a good moment to switch windows.
pub const PAUSE_MS: u64 = 3_000;
/// How often the windows are looked at.
pub const TICK_MS: u64 = 1_000;
/// A window seen for the first time (or after a failed nudge) is nudged this
/// soon, since nobody knows how long it has been quiet.
pub const SOON_MS: u64 = 60_000;
pub const EVERY_MIN_MIN: u64 = 1;
pub const EVERY_MIN_MAX: u64 = 19;

/// What Roblox is given.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Nudge {
    /// The mouse goes to the middle of Roblox's window, moves a hair and comes back.
    #[default]
    Move,
    /// A tap of Space: a jump, which every Roblox game hears.
    Jump,
}

/// One of Roblox's windows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Win {
    pub id: isize,
    /// It's the window in front, the one that hears the keys and mouse.
    pub front: bool,
    pub minimized: bool,
}

/// What to do now.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Act {
    Wait,
    /// Nudge this window; `switch`: bring it forward first and put the user's back after.
    Nudge { id: isize, switch: bool },
}

#[derive(Clone, Copy, Debug)]
struct Seen {
    /// When it's due a nudge.
    due: u64,
    /// When it last surely heard input (or was first seen).
    heard: u64,
}

/// Keeps track of how long each Roblox window has gone without input.
#[derive(Debug, Default)]
pub struct Watch {
    seen: HashMap<isize, Seen>,
    /// Roblox windows open at the last look.
    pub open: usize,
    pub nudges: u64,
    pub last_nudge: Option<u64>,
    /// Why it's waiting, or what went wrong.
    pub note: Option<String>,
}

impl Watch {
    /// Looks at Roblox's windows: `idle_ms` is how long since the user's last
    /// input anywhere; `busy`, the clicker or a recording is running.
    pub fn tick(&mut self, now: u64, wins: &[Win], idle_ms: u64, every_ms: u64, switch: bool, busy: bool) -> Act {
        self.seen.retain(|id, _| wins.iter().any(|w| w.id == *id));
        self.open = wins.len();
        self.note = None;
        for w in wins {
            // Nobody knows how long a window just found has been quiet: soon.
            let seen = self.seen.entry(w.id).or_insert(Seen { due: now + SOON_MS.min(every_ms), heard: now });
            // In front and the user just did something: Roblox heard it.
            if w.front && idle_ms < 2 * TICK_MS {
                *seen = Seen { due: now + every_ms, heard: now };
            }
        }
        let Some((w, quiet)) = wins
            .iter()
            .map(|w| (w, self.seen[&w.id]))
            .filter(|(_, s)| now >= s.due)
            .map(|(w, s)| (w, now - s.heard))
            .max_by_key(|(_, quiet)| *quiet)
        else {
            return Act::Wait;
        };
        if w.front {
            return Act::Nudge { id: w.id, switch: false };
        }
        if busy {
            self.note = Some("Waiting: the clicker or a recording is running.".into());
            return Act::Wait;
        }
        if !switch {
            self.note = Some("Roblox is behind another window: it's nudged when it's in front.".into());
            return Act::Wait;
        }
        if idle_ms >= PAUSE_MS || quiet >= FORCE_MS {
            return Act::Nudge { id: w.id, switch: true };
        }
        self.note = Some("Waiting for a pause in what you're doing to nudge Roblox.".into());
        Act::Wait
    }

    pub fn nudged(&mut self, id: isize, now: u64, every_ms: u64) {
        self.seen.insert(id, Seen { due: now + every_ms, heard: now });
        self.nudges += 1;
        self.last_nudge = Some(now);
    }

    /// A nudge didn't work: try again soon, not every second.
    pub fn failed(&mut self, id: isize, now: u64, why: String) {
        if let Some(s) = self.seen.get_mut(&id) {
            s.due = now + SOON_MS;
        }
        self.note = Some(why);
    }

    /// How long until the next nudge is due.
    pub fn next_in(&self, now: u64) -> Option<u64> {
        self.seen.values().map(|s| s.due.saturating_sub(now)).min()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIN: u64 = 60_000;
    const EVERY: u64 = 15 * MIN;

    fn win(id: isize, front: bool) -> Win {
        Win { id, front, minimized: false }
    }

    /// Runs ticks a second apart from `from` to `to`; returns the nudges and when.
    fn run(w: &mut Watch, from: u64, to: u64, wins: &[Win], idle: impl Fn(u64) -> u64, switch: bool, busy: bool) -> Vec<(u64, Act)> {
        let mut out = vec![];
        let mut t = from;
        while t <= to {
            let act = w.tick(t, wins, idle(t), EVERY, switch, busy);
            if let Act::Nudge { id, .. } = act {
                w.nudged(id, t, EVERY);
                out.push((t, act));
            }
            t += TICK_MS;
        }
        out
    }

    #[test]
    fn roblox_left_in_front_is_nudged_before_the_kick() {
        let mut w = Watch::default();
        let n = run(&mut w, 0, 45 * MIN, &[win(7, true)], |t| t + 10 * MIN, true, false);
        // Just found, it may have been quiet a while: nudged after a minute, then every 15.
        assert_eq!(n.iter().map(|(t, _)| t / MIN).collect::<Vec<_>>(), [1, 16, 31]);
        assert!(n.iter().all(|(_, a)| *a == Act::Nudge { id: 7, switch: false }));
        assert!(n.windows(2).all(|p| p[1].0 - p[0].0 < KICK_MS));
        assert_eq!((w.nudges, w.open, w.last_nudge), (3, 1, Some(31 * MIN)));
        assert_eq!(w.next_in(45 * MIN), Some(MIN));
    }

    #[test]
    fn someone_playing_is_never_nudged() {
        let mut w = Watch::default();
        assert!(run(&mut w, 0, 60 * MIN, &[win(7, true)], |_| 300, true, false).is_empty());
    }

    #[test]
    fn behind_another_window_it_waits_for_a_pause() {
        // Typing elsewhere (input every half second) until 16 minutes, then a pause.
        let mut w = Watch::default();
        let typing = |t: u64| if t < 16 * MIN { 500 } else { t - 16 * MIN };
        let n = run(&mut w, 0, 17 * MIN, &[win(7, false)], typing, true, false);
        assert_eq!(n, [(16 * MIN + PAUSE_MS, Act::Nudge { id: 7, switch: true })]);
        assert_eq!(w.note, None);
        // Never a pause: at 19 quiet minutes it goes anyway, before the kick.
        let mut w = Watch::default();
        let n = run(&mut w, 0, 20 * MIN, &[win(7, false)], |_| 500, true, false);
        assert_eq!(n, [(FORCE_MS, Act::Nudge { id: 7, switch: true })]);
        let mut w = Watch::default();
        run(&mut w, 0, 5 * MIN, &[win(7, false)], |_| 500, true, false);
        assert_eq!(w.note.as_deref(), Some("Waiting for a pause in what you're doing to nudge Roblox."));
    }

    #[test]
    fn it_says_why_it_waits() {
        let mut w = Watch::default();
        assert!(run(&mut w, 0, 30 * MIN, &[win(7, false)], |_| 10 * MIN, false, false).is_empty());
        assert_eq!(w.note.as_deref(), Some("Roblox is behind another window: it's nudged when it's in front."));
        let mut w = Watch::default();
        assert!(run(&mut w, 0, 30 * MIN, &[win(7, false)], |_| 10 * MIN, true, true).is_empty());
        assert!(w.note.unwrap().contains("clicker"));
        // In front, even a running clicker doesn't hold a nudge back.
        let mut w = Watch::default();
        assert_eq!(run(&mut w, 0, 15 * MIN, &[win(7, true)], |_| 10 * MIN, true, true).len(), 1);
    }

    #[test]
    fn several_windows_the_quietest_first_and_closed_ones_forgotten() {
        let mut w = Watch::default();
        let both = [win(1, true), win(2, false)];
        let idle = 10 * MIN;
        assert_eq!(w.tick(0, &[win(1, true)], idle, EVERY, true, false), Act::Wait);
        assert_eq!(w.tick(30_000, &both, idle, EVERY, true, false), Act::Wait);
        assert_eq!(w.tick(MIN, &both, idle, EVERY, true, false), Act::Nudge { id: 1, switch: false });
        w.nudged(1, MIN, EVERY);
        assert_eq!(w.tick(MIN + 1_000, &both, idle, EVERY, true, false), Act::Wait);
        assert_eq!(w.tick(90_000, &both, idle, EVERY, true, false), Act::Nudge { id: 2, switch: true });
        w.nudged(2, 90_000, EVERY);
        // Both due: window 1 has been quiet longer.
        assert_eq!(w.tick(17 * MIN, &both, idle, EVERY, true, false), Act::Nudge { id: 1, switch: false });
        assert_eq!(w.tick(20 * MIN, &[], 0, EVERY, true, false), Act::Wait);
        assert_eq!((w.open, w.next_in(20 * MIN)), (0, None));
    }

    #[test]
    fn a_failed_nudge_is_tried_again_in_a_minute() {
        let mut w = Watch::default();
        assert_eq!(w.tick(0, &[win(3, true)], 10 * MIN, EVERY, true, false), Act::Wait);
        assert!(matches!(w.tick(MIN, &[win(3, true)], 10 * MIN, EVERY, true, false), Act::Nudge { .. }));
        w.failed(3, MIN, "Windows didn't let Kakusei bring Roblox to the front.".into());
        assert_eq!(w.next_in(MIN), Some(SOON_MS));
        assert_eq!(w.tick(MIN + 1_000, &[win(3, true)], 10 * MIN, EVERY, true, false), Act::Wait);
        assert_eq!((w.nudges, w.note.is_some()), (0, false), "the note clears at the next look");
    }
}
