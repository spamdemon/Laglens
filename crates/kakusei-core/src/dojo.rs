//! The Dojo: typing games built from old books of strategy and conduct, and
//! short games that train memory, focus, self-control, speed, logic and
//! awareness. Each game trains one skill; every finished game earns that skill
//! XP, and the skills' levels add up to a level for the user, shown in a status
//! window. Three games a day are the day's training, with a bonus for doing all
//! three, and the days in a row with any training are a streak.
//!
//! Kept in `dojo\progress.json` (XP, best scores, the days trained) and
//! `dojo\texts.json` (texts the user pastes in to practise typing). This is
//! Kakusei's own data: nothing outside Kakusei changes, so none of it is in the
//! change log. Ask Kakusei sees the levels and scores, never the texts.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::changes::{data_dir, now_unix};

/// The skills, in the order the status window shows them.
pub const SKILLS: [&str; 7] = ["typing", "memory", "focus", "control", "speed", "logic", "awareness"];

/// A game, the skill it trains, and the scores it can report.
pub struct Game {
    pub id: &'static str,
    pub skill: &'static str,
    /// Times (seconds, milliseconds): a lower score is better.
    pub lower_is_better: bool,
    pub min: f64,
    pub max: f64,
}

pub const GAMES: [Game; 9] = [
    // Typing: net words a minute, or words caught.
    Game { id: "typing-passage", skill: "typing", lower_is_better: false, min: 0.0, max: 300.0 },
    Game { id: "typing-sprint", skill: "typing", lower_is_better: false, min: 0.0, max: 300.0 },
    Game { id: "typing-falling", skill: "typing", lower_is_better: false, min: 0.0, max: 2000.0 },
    // Memory: the most squares remembered at once.
    Game { id: "memory-grid", skill: "memory", lower_is_better: false, min: 0.0, max: 64.0 },
    // Focus: seconds to find 1 to 25.
    Game { id: "focus-table", skill: "focus", lower_is_better: true, min: 3.0, max: 3600.0 },
    // Control: right answers less wrong ones in 30 seconds.
    Game { id: "control-colors", skill: "control", lower_is_better: false, min: -200.0, max: 200.0 },
    // Speed: average reaction, in milliseconds.
    Game { id: "speed-draw", skill: "speed", lower_is_better: true, min: 80.0, max: 5000.0 },
    // Logic: right answers in 60 seconds.
    Game { id: "logic-math", skill: "logic", lower_is_better: false, min: 0.0, max: 300.0 },
    // Awareness: tactics named right, out of 10.
    Game { id: "awareness-tactics", skill: "awareness", lower_is_better: false, min: 0.0, max: 10.0 },
];

/// The most XP one game can earn, and the least a finished game earns.
pub const XP_MAX: u32 = 150;
pub const XP_MIN: u32 = 5;
/// XP for doing all three of the day's games.
pub const DAILY_BONUS: u32 = 50;
/// The highest level, for a skill and for the user.
pub const LEVEL_MAX: u32 = 99;
/// Texts the user pastes in: how many, and how long each.
pub const MAX_TEXTS: usize = 50;
pub const MAX_TEXT_CHARS: usize = 20_000;
pub const MAX_TITLE: usize = 80;
/// How many past games, and past days, are kept.
const RECENT: usize = 50;
const DAYS_KEPT: usize = 400;

/// Titles for the user's level, from the level each starts at.
const TITLES: [(u32, &str); 8] = [
    (1, "Beginner"),
    (4, "Student"),
    (8, "Apprentice"),
    (13, "Adept"),
    (20, "Expert"),
    (30, "Master"),
    (45, "Grandmaster"),
    (70, "Sage"),
];

pub fn game(id: &str) -> Option<&'static Game> {
    GAMES.iter().find(|g| g.id == id)
}

/// XP for one finished game. Typing counts accuracy (0–100 %) too.
pub fn xp_for(game: &Game, score: f64, accuracy: Option<f64>) -> u32 {
    let acc = accuracy.unwrap_or(100.0).clamp(0.0, 100.0) / 100.0;
    let raw = match game.id {
        "typing-passage" | "typing-sprint" => score.min(200.0) * acc,
        "typing-falling" => score * 3.0,
        "memory-grid" => score * 12.0,
        "focus-table" => 130.0 - score * 2.0,
        "control-colors" => score * 4.0,
        "speed-draw" => (600.0 - score) / 3.0,
        "logic-math" => score * 5.0,
        "awareness-tactics" => score * 10.0,
        _ => 0.0,
    };
    (raw.round().max(0.0) as u32).clamp(XP_MIN, XP_MAX)
}

/// Where some XP puts a skill (`step` 100, `grow` 40) or the user (400, 150):
/// a level takes `step + grow × (level − 1)` XP to pass.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Level {
    pub level: u32,
    /// XP into this level, and the XP this level takes.
    pub into: u64,
    pub need: u64,
}

pub fn level_of(xp: u64, step: u64, grow: u64) -> Level {
    let mut level = 1u32;
    let mut left = xp;
    loop {
        let need = step + grow * u64::from(level - 1);
        if level >= LEVEL_MAX {
            return Level { level, into: need, need };
        }
        if left < need {
            return Level { level, into: left, need };
        }
        left -= need;
        level += 1;
    }
}

fn skill_level(xp: u64) -> Level {
    level_of(xp, 100, 40)
}

fn user_level(xp: u64) -> Level {
    level_of(xp, 400, 150)
}

pub fn title_for(level: u32) -> &'static str {
    TITLES.iter().rev().find(|(from, _)| level >= *from).map(|(_, t)| *t).unwrap_or("Beginner")
}

// ---------------------------------------------------------------- days

/// Whether `day` is a real day, `YYYY-MM-DD`.
pub fn check_day(day: &str) -> bool {
    day_number(day).is_some()
}

/// Days since 1970-01-01 for `YYYY-MM-DD`.
fn day_number(day: &str) -> Option<i64> {
    let b = day.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let y: i64 = day[0..4].parse().ok()?;
    let m: u32 = day[5..7].parse().ok()?;
    let d: u32 = day[8..10].parse().ok()?;
    if !(1970..=2200).contains(&y) || !(1..=12).contains(&m) || d < 1 {
        return None;
    }
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let len = [31, if leap { 29 } else { 28 }, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m as usize - 1];
    if d > len {
        return None;
    }
    // Days from civil, after Howard Hinnant's algorithm.
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (i64::from(m) + 9) % 12;
    let doy = (153 * mp + 2) / 5 + i64::from(d) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe - 719_468)
}

/// Today in UTC, for when the user's own day isn't known (Ask Kakusei).
pub fn utc_today() -> String {
    let (y, m, d) = crate::reports::civil((now_unix() / 86_400) as i64);
    format!("{y:04}-{m:02}-{d:02}")
}

/// The three games for a day: one typing game and two others, the same all day.
pub fn daily(day: &str) -> [&'static str; 3] {
    // FNV-1a over the day, so each day has its own mix.
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in day.bytes() {
        h ^= u64::from(b);
        h = h.wrapping_mul(0x0100_0000_01b3);
    }
    let typing = &GAMES[..3];
    let others = &GAMES[3..];
    let a = (h % others.len() as u64) as usize;
    let b = (a + 1 + ((h >> 16) % (others.len() as u64 - 1)) as usize) % others.len();
    [typing[((h >> 32) % 3) as usize].id, others[a].id, others[b].id]
}

/// Days in a row with training, ending today or yesterday.
fn streak(days: &[String], today: &str) -> u32 {
    let Some(t) = day_number(today) else { return 0 };
    let mut nums: Vec<i64> = days.iter().filter_map(|d| day_number(d)).filter(|n| *n <= t).collect();
    nums.sort_unstable();
    nums.dedup();
    let Some(&last) = nums.last() else { return 0 };
    if last < t - 1 {
        return 0;
    }
    let mut run = 1;
    for w in nums.windows(2).rev() {
        if w[1] - w[0] == 1 {
            run += 1;
        } else {
            break;
        }
    }
    run
}

// ---------------------------------------------------------------- progress

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Stored {
    /// XP for each skill.
    xp: BTreeMap<String, u64>,
    /// XP from the day's training bonus, which counts for the user's level only.
    bonus_xp: u64,
    best: BTreeMap<String, f64>,
    plays: BTreeMap<String, u32>,
    /// Days with any training, oldest first.
    days: Vec<String>,
    /// The games played on `done_day`.
    done_day: String,
    done: Vec<String>,
    /// Days the bonus was given.
    bonus_days: Vec<String>,
    recent: Vec<Played>,
}

/// A game the user finished.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Played {
    pub game: String,
    pub score: f64,
    pub accuracy: Option<f64>,
    pub xp: u32,
    pub at: u64,
    pub day: String,
}

/// What a game reports when it ends.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub game: String,
    pub score: f64,
    #[serde(default)]
    pub accuracy: Option<f64>,
    /// The user's own day, `YYYY-MM-DD`.
    pub day: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillStatus {
    pub id: String,
    pub xp: u64,
    #[serde(flatten)]
    pub level: Level,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameStatus {
    pub id: String,
    pub skill: String,
    pub best: Option<f64>,
    pub plays: u32,
    pub lower_is_better: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyGame {
    pub game: String,
    pub done: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DojoStatus {
    pub day: String,
    #[serde(flatten)]
    pub level: Level,
    pub total_xp: u64,
    pub title: String,
    pub skills: Vec<SkillStatus>,
    pub games: Vec<GameStatus>,
    pub daily: Vec<DailyGame>,
    pub daily_bonus: u32,
    pub daily_done: bool,
    pub streak: u32,
    pub days_trained: usize,
    pub recent: Vec<Played>,
}

/// What finishing a game earned.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Recorded {
    pub status: DojoStatus,
    pub xp: u32,
    /// The day's bonus, when this game finished the day's training.
    pub bonus: u32,
    pub new_best: bool,
    /// The skill's new level, and the user's, when either went up.
    pub skill_level_up: Option<u32>,
    pub level_up: Option<u32>,
}

pub fn dir() -> PathBuf {
    data_dir().join("dojo")
}

fn progress_path() -> PathBuf {
    dir().join("progress.json")
}

fn texts_path() -> PathBuf {
    dir().join("texts.json")
}

fn read_json<T: for<'de> Deserialize<'de> + Default>(p: PathBuf) -> T {
    fs::read(p).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write_json<T: Serialize>(p: PathBuf, v: &T, what: &str) -> Result<(), String> {
    fs::create_dir_all(dir()).map_err(|e| format!("Couldn't save {what}: {e}"))?;
    let tmp = p.with_extension("json.tmp");
    let text = serde_json::to_vec(v).map_err(|e| e.to_string())?;
    fs::write(&tmp, text).and_then(|_| fs::rename(&tmp, &p)).map_err(|e| format!("Couldn't save {what}: {e}"))
}

fn total_xp(s: &Stored) -> u64 {
    s.xp.values().sum::<u64>() + s.bonus_xp
}

fn status_of(s: &Stored, day: &str) -> DojoStatus {
    let total = total_xp(s);
    let level = user_level(total);
    let today = daily(day);
    let done_today: &[String] = if s.done_day == day { &s.done } else { &[] };
    let daily: Vec<DailyGame> = today.iter().map(|g| DailyGame { game: g.to_string(), done: done_today.iter().any(|d| d == g) }).collect();
    DojoStatus {
        day: day.to_string(),
        level,
        total_xp: total,
        title: title_for(level.level).to_string(),
        skills: SKILLS
            .iter()
            .map(|k| {
                let xp = s.xp.get(*k).copied().unwrap_or(0);
                SkillStatus { id: k.to_string(), xp, level: skill_level(xp) }
            })
            .collect(),
        games: GAMES
            .iter()
            .map(|g| GameStatus {
                id: g.id.into(),
                skill: g.skill.into(),
                best: s.best.get(g.id).copied(),
                plays: s.plays.get(g.id).copied().unwrap_or(0),
                lower_is_better: g.lower_is_better,
            })
            .collect(),
        daily_done: daily.iter().all(|d| d.done),
        daily,
        daily_bonus: DAILY_BONUS,
        streak: streak(&s.days, day),
        days_trained: s.days.len(),
        recent: s.recent.iter().rev().take(12).cloned().collect(),
    }
}

/// The Dojo as of the user's `day`.
pub fn status(day: &str) -> Result<DojoStatus, String> {
    if !check_day(day) {
        return Err("That isn't a day.".into());
    }
    Ok(status_of(&read_json(progress_path()), day))
}

/// Puts a finished game in the progress: its XP, a best score, the day.
pub fn record(session: Session) -> Result<Recorded, String> {
    let g = game(&session.game).ok_or("Kakusei doesn't know that game.")?;
    if !check_day(&session.day) {
        return Err("That isn't a day.".into());
    }
    if !session.score.is_finite() || session.accuracy.is_some_and(|a| !a.is_finite()) {
        return Err("That score isn't a number.".into());
    }
    let score = session.score.clamp(g.min, g.max);
    let accuracy = session.accuracy.map(|a| a.clamp(0.0, 100.0));
    let mut s: Stored = read_json(progress_path());
    let day = session.day.clone();

    let before_user = user_level(total_xp(&s)).level;
    let before_skill = skill_level(s.xp.get(g.skill).copied().unwrap_or(0)).level;
    let xp = xp_for(g, score, accuracy);
    *s.xp.entry(g.skill.into()).or_default() += u64::from(xp);
    *s.plays.entry(g.id.into()).or_default() += 1;
    let new_best = match s.best.get(g.id) {
        None => true,
        Some(&b) => (g.lower_is_better && score < b) || (!g.lower_is_better && score > b),
    };
    if new_best {
        s.best.insert(g.id.into(), score);
    }
    if !s.days.contains(&day) {
        s.days.push(day.clone());
        s.days.sort_by_key(|d| day_number(d).unwrap_or(0));
        let extra = s.days.len().saturating_sub(DAYS_KEPT);
        s.days.drain(..extra);
    }
    if s.done_day != day {
        s.done_day = day.clone();
        s.done.clear();
    }
    if !s.done.iter().any(|d| d == g.id) {
        s.done.push(g.id.into());
    }
    let mut bonus = 0;
    let todays = daily(&day);
    if todays.iter().all(|t| s.done.iter().any(|d| d == t)) && !s.bonus_days.contains(&day) {
        bonus = DAILY_BONUS;
        s.bonus_xp += u64::from(DAILY_BONUS);
        s.bonus_days.push(day.clone());
        let extra = s.bonus_days.len().saturating_sub(60);
        s.bonus_days.drain(..extra);
    }
    s.recent.push(Played { game: g.id.into(), score, accuracy, xp, at: now_unix(), day: day.clone() });
    let extra = s.recent.len().saturating_sub(RECENT);
    s.recent.drain(..extra);
    write_json(progress_path(), &s, "your Dojo progress")?;

    let after_skill = skill_level(s.xp.get(g.skill).copied().unwrap_or(0)).level;
    let after_user = user_level(total_xp(&s)).level;
    Ok(Recorded {
        status: status_of(&s, &day),
        xp,
        bonus,
        new_best,
        skill_level_up: (after_skill > before_skill).then_some(after_skill),
        level_up: (after_user > before_user).then_some(after_user),
    })
}

/// Starts over: every level back to 1, best scores and days gone. Texts stay.
pub fn reset(day: &str) -> Result<DojoStatus, String> {
    if !check_day(day) {
        return Err("That isn't a day.".into());
    }
    let p = progress_path();
    if p.exists() {
        fs::remove_file(&p).map_err(|e| format!("Couldn't start over: {e}"))?;
    }
    Ok(status_of(&Stored::default(), day))
}

// ---------------------------------------------------------------- the user's own texts

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnText {
    pub id: String,
    pub title: String,
    pub body: String,
    pub added: u64,
}

/// Text made easy to type: straight quotes, plain dashes, no tabs or control
/// characters, single spaces, and at most one blank line in a row.
pub fn typeable(s: &str) -> String {
    let mut t = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '\u{2018}' | '\u{2019}' | '\u{201A}' | '\u{201B}' | '\u{2032}' | '`' => t.push('\''),
            '\u{201C}' | '\u{201D}' | '\u{201E}' | '\u{201F}' | '\u{2033}' => t.push('"'),
            '\u{2010}'..='\u{2015}' | '\u{2212}' => t.push('-'),
            '\u{2026}' => t.push_str("..."),
            '\u{00A0}' | '\u{2007}' | '\u{202F}' | '\t' => t.push(' '),
            '\r' => {}
            '\n' => t.push('\n'),
            c if c.is_control() || ('\u{200B}'..='\u{200D}').contains(&c) || c == '\u{FEFF}' => {}
            c => t.push(c),
        }
    }
    let mut out = String::with_capacity(t.len());
    let mut blank = 0;
    for line in t.split('\n') {
        let line = line.split(' ').filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
        if line.is_empty() {
            blank += 1;
            if blank == 1 && !out.is_empty() {
                out.push('\n');
            }
            continue;
        }
        if !out.is_empty() {
            out.push('\n');
        }
        blank = 0;
        out.push_str(&line);
    }
    out.trim().to_string()
}

pub fn texts() -> Vec<OwnText> {
    read_json(texts_path())
}

/// Keeps a text to practise on (a new one, or `id`'s new words).
pub fn save_text(id: Option<&str>, title: &str, body: &str) -> Result<Vec<OwnText>, String> {
    let body = typeable(body);
    if body.chars().count() < 20 {
        return Err("Paste in a bit more text: at least a sentence or two.".into());
    }
    if body.chars().count() > MAX_TEXT_CHARS {
        return Err(format!("That text is too long: the most is {MAX_TEXT_CHARS} characters. Split it into parts."));
    }
    let title: String = title.chars().filter(|c| !c.is_control()).take(MAX_TITLE).collect();
    let title = match title.trim() {
        "" => body.split_whitespace().take(5).collect::<Vec<_>>().join(" "),
        t => t.to_string(),
    };
    let mut list = texts();
    match id {
        Some(id) => {
            let t = list.iter_mut().find(|t| t.id == id).ok_or("That text isn't there any more.")?;
            t.title = title;
            t.body = body;
        }
        None => {
            if list.len() >= MAX_TEXTS {
                return Err(format!("You have {MAX_TEXTS} texts already. Delete one to add another."));
            }
            let id = uuid::Uuid::new_v4().simple().to_string()[..12].to_string();
            list.push(OwnText { id, title, body, added: now_unix() });
        }
    }
    write_json(texts_path(), &list, "your text")?;
    Ok(list)
}

pub fn delete_text(id: &str) -> Result<Vec<OwnText>, String> {
    let mut list = texts();
    let before = list.len();
    list.retain(|t| t.id != id);
    if list.len() == before {
        return Err("That text isn't there any more.".into());
    }
    write_json(texts_path(), &list, "your texts")?;
    Ok(list)
}

/// The Dojo for Ask Kakusei: levels, scores and the streak. No texts, only how many.
pub fn for_claude() -> serde_json::Value {
    let st = status_of(&read_json(progress_path()), &utc_today());
    serde_json::json!({
        "level": st.level.level,
        "title": st.title,
        "xpIntoLevel": st.level.into,
        "xpForNextLevel": st.level.need,
        "skills": st.skills.iter().map(|k| serde_json::json!({ "skill": k.id, "level": k.level.level, "xp": k.xp })).collect::<Vec<_>>(),
        "games": st.games.iter().map(|g| serde_json::json!({
            "game": g.id, "skill": g.skill, "plays": g.plays, "best": g.best, "lowerIsBetter": g.lower_is_better,
        })).collect::<Vec<_>>(),
        "todaysTraining": st.daily.iter().map(|d| serde_json::json!({ "game": d.game, "done": d.done })).collect::<Vec<_>>(),
        "streakDays": st.streak,
        "daysTrained": st.days_trained,
        "ownTexts": texts().len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    fn play(game: &str, score: f64, day: &str) -> Recorded {
        record(Session { game: game.into(), score, accuracy: None, day: day.into() }).unwrap()
    }

    #[test]
    fn xp_follows_each_game_and_stays_in_bounds() {
        let g = |id| game(id).unwrap();
        assert_eq!(xp_for(g("typing-passage"), 40.0, Some(95.0)), 38);
        assert_eq!(xp_for(g("typing-sprint"), 900.0, None), XP_MAX);
        assert_eq!(xp_for(g("memory-grid"), 6.0, None), 72);
        assert_eq!(xp_for(g("focus-table"), 30.0, None), 70);
        assert_eq!(xp_for(g("focus-table"), 500.0, None), XP_MIN);
        assert_eq!(xp_for(g("control-colors"), -8.0, None), XP_MIN);
        assert_eq!(xp_for(g("speed-draw"), 270.0, None), 110);
        assert_eq!(xp_for(g("logic-math"), 18.0, None), 90);
        assert_eq!(xp_for(g("awareness-tactics"), 7.0, None), 70);
        assert_eq!(xp_for(g("typing-falling"), 20.0, None), 60);
    }

    #[test]
    fn levels_take_more_xp_as_they_go() {
        assert_eq!(level_of(0, 100, 40), Level { level: 1, into: 0, need: 100 });
        assert_eq!(level_of(99, 100, 40), Level { level: 1, into: 99, need: 100 });
        assert_eq!(level_of(100, 100, 40), Level { level: 2, into: 0, need: 140 });
        assert_eq!(level_of(250, 100, 40), Level { level: 3, into: 10, need: 180 });
        assert_eq!(level_of(u64::MAX / 4, 100, 40).level, LEVEL_MAX);
        assert_eq!(title_for(1), "Beginner");
        assert_eq!(title_for(13), "Adept");
        assert_eq!(title_for(99), "Sage");
    }

    #[test]
    fn days_are_checked_and_counted() {
        assert_eq!(day_number("1970-01-01"), Some(0));
        assert_eq!(day_number("2026-12-06"), Some(20_793));
        assert_eq!(day_number("2000-02-29"), Some(11_016));
        for bad in ["2026-02-29", "2026-13-01", "2026-1-01", "tomorrow", "2026-12-00", ""] {
            assert!(!check_day(bad), "{bad}");
        }
        let days: Vec<String> = ["2026-12-10", "2026-12-12", "2026-12-13", "2026-12-14"].map(String::from).to_vec();
        assert_eq!(streak(&days, "2026-12-14"), 3);
        // Yesterday still counts: the streak isn't lost until a whole day goes by.
        assert_eq!(streak(&days, "2026-12-15"), 3);
        assert_eq!(streak(&days, "2026-12-16"), 0);
        // Across a month and a year.
        let days: Vec<String> = ["2026-12-31", "2027-01-01"].map(String::from).to_vec();
        assert_eq!(streak(&days, "2027-01-01"), 2);
    }

    #[test]
    fn each_day_has_one_typing_game_and_two_different_others() {
        let mut seen = std::collections::HashSet::new();
        for n in 0..60 {
            let (y, m, d) = crate::reports::civil(20_800 + n);
            let day = format!("{y:04}-{m:02}-{d:02}");
            let [t, a, b] = daily(&day);
            assert_eq!(game(t).unwrap().skill, "typing");
            assert_ne!(game(a).unwrap().skill, "typing");
            assert_ne!(game(b).unwrap().skill, "typing");
            assert_ne!(a, b);
            assert_eq!(daily(&day), [t, a, b], "the same all day");
            seen.insert(a);
        }
        assert!(seen.len() >= 5, "the days mix the games up");
    }

    #[test]
    fn playing_earns_xp_best_scores_and_the_days_bonus() {
        with_temp_data_dir(|| {
            let day = "2026-12-19";
            let st = status(day).unwrap();
            assert_eq!(st.level.level, 1);
            assert_eq!(st.streak, 0);
            assert!(st.daily.iter().all(|d| !d.done));

            let r = play("speed-draw", 300.0, day);
            assert_eq!(r.xp, 100);
            assert!(r.new_best);
            assert_eq!(r.skill_level_up, Some(2));
            // A slower time isn't a best; a faster one is.
            assert!(!play("speed-draw", 320.0, day).new_best);
            let r = play("speed-draw", 250.0, day);
            assert!(r.new_best);
            let speed = r.status.games.iter().find(|g| g.id == "speed-draw").unwrap();
            assert_eq!((speed.best, speed.plays), (Some(250.0), 3));
            assert_eq!(r.status.streak, 1);

            // The day's three games give the bonus once.
            let todays = daily(day);
            let mut bonus = 0;
            for g in todays {
                bonus += play(g, 10.0, day).bonus;
            }
            assert_eq!(bonus, DAILY_BONUS);
            assert_eq!(play(todays[0], 10.0, day).bonus, 0);
            let st = status(day).unwrap();
            assert!(st.daily_done);
            let skills: u64 = st.skills.iter().map(|k| k.xp).sum();
            assert_eq!(st.total_xp, skills + u64::from(DAILY_BONUS));

            // The next day: a new day's training, and the streak grows.
            let next = play("logic-math", 12.0, "2026-12-20");
            assert_eq!(next.status.streak, 2);
            assert_eq!(next.status.days_trained, 2);
            assert!(!next.status.daily_done || daily("2026-12-20").contains(&"logic-math"));
        });
    }

    #[test]
    fn bad_games_and_scores_are_refused_and_wild_ones_held_in() {
        with_temp_data_dir(|| {
            let day = "2026-12-19";
            let bad = |game: &str, score: f64, day: &str| record(Session { game: game.into(), score, accuracy: None, day: day.into() }).is_err();
            assert!(bad("chess", 10.0, day));
            assert!(bad("logic-math", f64::NAN, day));
            assert!(bad("logic-math", f64::INFINITY, day));
            assert!(bad("logic-math", 10.0, "someday"));
            assert!(record(Session { game: "typing-passage".into(), score: 50.0, accuracy: Some(f64::NAN), day: day.into() }).is_err());
            assert_eq!(status(day).unwrap().total_xp, 0, "nothing was kept");

            // An impossible reaction time is held to the fastest a person can do.
            let r = play("speed-draw", 1.0, day);
            assert_eq!(r.status.games.iter().find(|g| g.id == "speed-draw").unwrap().best, Some(80.0));
            assert!(r.xp <= XP_MAX);
            let r = play("awareness-tactics", 50.0, day);
            assert_eq!(r.status.games.iter().find(|g| g.id == "awareness-tactics").unwrap().best, Some(10.0));
        });
    }

    #[test]
    fn starting_over_keeps_the_texts() {
        with_temp_data_dir(|| {
            let day = "2026-12-19";
            play("memory-grid", 7.0, day);
            save_text(None, "Notes", "The quick brown fox jumps over the lazy dog, twice.").unwrap();
            let st = reset(day).unwrap();
            assert_eq!(st.total_xp, 0);
            assert_eq!(status(day).unwrap().total_xp, 0);
            assert_eq!(texts().len(), 1);
        });
    }

    #[test]
    fn own_texts_are_made_typeable_and_kept_in_bounds() {
        assert_eq!(typeable("\u{201C}Hello\u{201D} \u{2014} it\u{2019}s\tme\u{2026}"), "\"Hello\" - it's me...");
        assert_eq!(typeable("  one  \r\n\r\n\r\n\r\n two\u{00A0}\u{00A0}three \u{200B}"), "one\n\ntwo three");
        with_temp_data_dir(|| {
            assert!(save_text(None, "x", "too short").is_err());
            assert!(save_text(None, "x", &"a ".repeat(MAX_TEXT_CHARS)).is_err());
            let list = save_text(None, "", "Rules for myself: be early, be kind, keep going.").unwrap();
            assert_eq!(list[0].title, "Rules for myself: be early,");
            let id = list[0].id.clone();
            let list = save_text(Some(&id), "My rules", "Be early. Be kind. Keep going, every single day.").unwrap();
            assert_eq!(list.len(), 1);
            assert_eq!(list[0].title, "My rules");
            assert!(save_text(Some("gone"), "x", "Some text that is long enough to keep.").is_err());
            assert!(delete_text(&id).unwrap().is_empty());
            assert!(delete_text(&id).is_err());
        });
    }

    #[test]
    fn claude_sees_levels_and_how_many_texts_never_the_texts() {
        with_temp_data_dir(|| {
            save_text(None, "Private plans", "Things I would rather keep to myself, written down.").unwrap();
            play("logic-math", 20.0, &utc_today());
            let v = for_claude().to_string();
            assert!(v.contains("\"ownTexts\":1"));
            assert!(v.contains("logic-math"));
            assert!(!v.contains("Private plans"));
            assert!(!v.contains("rather keep"));
        });
    }
}
