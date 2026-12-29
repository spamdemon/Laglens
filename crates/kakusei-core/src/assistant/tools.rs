//! The read-only tools Ask Kakusei can use. None of them changes anything.

use serde_json::{json, Map, Value};

use super::ToolRunner;

/// Kakusei's look, without the wallpaper's file name.
fn look_for_claude(l: &crate::looks::Look) -> Value {
    json!({
        "theme": l.theme,
        "accent": l.accent,
        "accent2": l.accent2,
        "corners": l.corners,
        "buttons": l.buttons,
        "glassPanels": l.panels == "glass",
        "font": l.font,
        "readingFont": l.reading,
        "wallpaper": l.wallpaper,
        "scene": (l.wallpaper == "live").then_some(&l.scene),
        "darkerPercent": l.dim,
        "blurPx": l.blur,
        "solidPanelsPercent": l.glass,
        "moves": l.motion,
        "standsStillInGames": l.pause_in_game,
        "standsStillOnBattery": l.pause_on_battery,
        "compact": l.compact,
    })
}

/// Kakusei's own checks, as tools for Claude.
pub struct KakuseiTools;

struct Def {
    name: &'static str,
    label: &'static str,
    description: &'static str,
    schema: fn() -> Value,
}

fn no_input() -> Value {
    json!({ "type": "object", "properties": {}, "additionalProperties": false })
}

const DEFS: &[Def] = &[
    Def {
        name: "scan_pc",
        label: "Scanning your PC",
        description: "Runs Kakusei's read-only PC check-up (about 2 seconds) and returns the health score, hardware, \
                      Windows version, displays, power settings, disks, the busiest apps, and every finding with its \
                      severity and whether Kakusei has a one-click fix for it. Use for anything about this PC's speed, \
                      lag, FPS, memory, drivers, startup apps or settings.",
        schema: no_input,
    },
    Def {
        name: "optimization_plan",
        label: "Planning a full optimization",
        description: "Scans the PC (about 2 seconds) and returns what Kakusei's \"Optimize everything\" button would do \
                      here, without doing it: background apps it can close and the RAM each uses, settings it would \
                      change, startup apps it would turn off, and cleanups with the space each frees; which of these are \
                      ticked by default and which can be undone; the current score; problems only the user can fix \
                      (with steps); and hardware limits, which never cost points. Use for \"how do I get to 100\", \
                      \"why is my RAM full\" or \"what would optimizing change\".",
        schema: no_input,
    },
    Def {
        name: "check_network",
        label: "Checking your connection",
        description: "Pings the router and the internet for about 5 seconds and returns latency, jitter, packet loss, \
                      DNS time, the connection type (Wi-Fi details or Ethernet) and findings that say whether lag comes \
                      from Wi-Fi, the PC or the internet provider.",
        schema: no_input,
    },
    Def {
        name: "check_route",
        label: "Following the route to a server",
        description: "Follows the route to a server (about 3 seconds, like tracert) and returns how many ms each part \
                      of the way adds: the home network, the internet provider's first hops and the rest of the way; \
                      where the lag starts; and whether a gaming VPN could help (it can't when the lag is at home or \
                      at the provider). Without `server` it checks Cloudflare (1.1.1.1). Use for \"where does my lag \
                      come from\" or \"would a VPN lower my ping\".",
        schema: || {
            json!({
                "type": "object",
                "properties": { "server": { "type": "string", "description": "A server's host name or IPv4 address, if the user gave one. Leave out for Cloudflare." } },
                "additionalProperties": false
            })
        },
    },
    Def {
        name: "playstation_overview",
        label: "Looking at your PlayStation controller",
        description: "Returns the PlayStation controllers connected to this PC (DualSense, DualSense Edge, DualShock 4: \
                      USB or Bluetooth, battery when it can be read) and whether this PC is ready for PS Remote Play \
                      (app installed, Windows, processor, connection, steadiness, controller), each check with a state and \
                      advice. Read-only. The stick drift test runs on the PlayStation page, because the controller must \
                      lie untouched while it listens.",
        schema: no_input,
    },
    Def {
        name: "game_settings",
        label: "Looking at your game settings",
        description: "Returns Fortnite's and Roblox's settings on this PC next to the pro-style values a named source \
                      recommends (Epic's competitive guide, ProSettings.net's pro player survey, Roblox's own Maximum \
                      Frame Rate matched to the screen): each setting's value now, the recommended value, why, its \
                      source, and whether Kakusei can change it; plus settings to change in the game itself. Read-only. \
                      The user changes them on the Game settings page, only while the game is closed.",
        schema: no_input,
    },
    Def {
        name: "retro_games",
        label: "Looking at your retro games",
        description: "Returns the user's retro games: the systems in their games folder with game titles and which \
                      emulator plays them, what's missing (an emulator, a RetroArch core, a BIOS from their own console), \
                      the emulators found on this PC (RetroArch, mGBA, melonDS, DuckStation, PCSX2, PPSSPP, Dolphin) and \
                      whether GB Studio is installed. Also which games play in Kakusei's own window (it has cheats), \
                      how many cheats are on for each (never the codes), and which are Pokémon games whose party \
                      pokemon_party can read. Also whether Kakusei's built-in emulator (mGBA) is in this copy and \
                      on, and how many save backups Kakusei keeps for each game. Read-only; no file paths. The user plays games and chooses the folder on \
                      the Retro games page.",
        schema: no_input,
    },
    Def {
        name: "pokemon_party",
        label: "Looking at your Pokémon party",
        description: "Reads the party from the save of one of the user's Pokémon games (Red, Blue, Yellow, Ruby, \
                      Sapphire, Emerald, FireRed, LeafGreen) in their games folder: each Pokémon's species, nickname, \
                      level, moves, stats, IVs and EVs (DVs and stat experience in Red/Blue/Yellow), and in the Game Boy \
                      Advance games its nature, held item, Poké Ball and whether it's shiny. Read-only; no trainer name, ID or file \
                      paths. Without `game` it reads the only Pokémon game there is, or lists them. The user changes \
                      the party on the Retro games page with the admin password.",
        schema: || {
            json!({
                "type": "object",
                "properties": { "game": { "type": "string", "description": "The game's title as retro_games lists it, like \"Pokemon Emerald\". Leave out when there's only one." } },
                "additionalProperties": false
            })
        },
    },
    Def {
        name: "vpn_overview",
        label: "Looking at your VPN",
        description: "Returns the VPNs on this PC (Windows VPN connections, and VPN apps by name), which are connected, \
                      whether a VPN carries the traffic right now, and ping from the last network check with a VPN and \
                      without one, with which is faster. Read-only. The user switches Windows VPN connections on the \
                      Network page; VPN apps in their own app.",
        schema: no_input,
    },
    Def {
        name: "storage_overview",
        label: "Looking at storage",
        description: "Returns each drive's size and free space, and how much space each of Kakusei's clean-up \
                      categories could free (temp files, caches, Recycle Bin, old downloads...). Nothing is deleted.",
        schema: no_input,
    },
    Def {
        name: "list_devices",
        label: "Checking your devices",
        description: "Returns the user's devices tracked with Kakusei Devices (PCs that share the user's device key, plus \
                      iPhone check-ins): name, type, when each last checked in, OS, battery, free space, health score, \
                      network, and alerts such as offline devices or low disk space.",
        schema: no_input,
    },
    Def {
        name: "recent_problems",
        label: "Reading Windows' problem logs",
        description: "Reads this PC's Windows event logs for crashes, blue screens, unexpected shutdowns, app crashes, \
                      and driver, disk and update errors, grouped with counts and the most recent time of each.",
        schema: || {
            json!({
                "type": "object",
                "properties": { "days": { "type": "integer", "minimum": 1, "maximum": 30, "description": "How many days back to look. Default 7." } },
                "additionalProperties": false
            })
        },
    },
    Def {
        name: "installed_apps",
        label: "Listing installed apps",
        description: "Lists programs installed on this PC: name, publisher, version, install date and size. Optionally \
                      filtered by a word in the name or publisher.",
        schema: || {
            json!({
                "type": "object",
                "properties": { "search": { "type": "string", "description": "Only apps whose name or publisher contains this text." } },
                "additionalProperties": false
            })
        },
    },
    Def {
        name: "security_overview",
        label: "Checking security settings",
        description: "Returns Windows Security (antivirus, real-time protection, signature age), firewall, Windows \
                      Update (last update installed, restart pending), the user accounts on this PC and which are \
                      administrators, and which programs accept connections from the network.",
        schema: no_input,
    },
    Def {
        name: "change_history",
        label: "Reading Kakusei's change log",
        description: "Lists the changes Kakusei has made on this PC and in the user's Roblox game (fixes, clean-ups, \
                      bans, data edits), when, and whether each can still be undone from the Changes page.",
        schema: no_input,
    },
    Def {
        name: "roblox_game",
        label: "Checking your Roblox game",
        description: "Returns the Roblox game the user linked in Kakusei: its name and IDs, what its Open Cloud API key \
                      is allowed to do, whether the Kakusei Luau library is installed in their Rojo project (up to date \
                      or edited), the game's public stats (playing now, visits, favorites, server size), every live \
                      server's players, server FPS, average ping, average player FPS, uptime and place version, and the \
                      banned players with the reason they see. Read-only. Use for questions about their Roblox game, \
                      its servers, lag inside their game, or bans.",
        schema: no_input,
    },
    Def {
        name: "roblox_library_code",
        label: "Reading the Kakusei Luau library",
        description: "Returns the Luau source of one file of the Kakusei library (what Kakusei installs into the user's \
                      Rojo project), or, without `file`, the list of files and what each does. Read the real code \
                      before explaining how to use SafeData, RemoteGuard, the in-game admin commands or Config.",
        schema: || {
            let names: Vec<&str> = crate::roblox::library::FILES.iter().map(|f| f.name).collect();
            json!({
                "type": "object",
                "properties": { "file": { "type": "string", "enum": names, "description": "The file to read. Leave out for the list." } },
                "additionalProperties": false
            })
        },
    },
    Def {
        name: "music",
        label: "Looking at your music",
        description: "The Music page: how many songs, artists and hours are in the user's music folders, their playlists' \
                      names and sizes, and whether Spotify is connected (with their Spotify playlists' names and sizes). \
                      No file or folder locations. Use for questions about their music, playlists or the Spotify link.",
        schema: no_input,
    },
    Def {
        name: "journal_status",
        label: "Checking whether your journal is locked",
        description: "Only whether the user has made a Journal (on the Journal page) and whether it's unlocked right now. \
                      Never anything in it: Kakusei doesn't give the journal's entries, titles, tags, moods, password or \
                      recovery key to Ask Kakusei, so you can't read or search it.",
        schema: no_input,
    },
    Def {
        name: "dojo",
        label: "Looking at your Dojo training",
        description: "The Dojo page: the user's level and title, each skill's level and XP (typing, memory, focus, control, \
                      speed, logic, awareness), each game's plays and best score (times are lower-is-better), today's three \
                      training games and which are done, and their streak. Only how many texts they pasted in, never the texts. \
                      Use for questions about their training, what to practise next, or how they're doing.",
        schema: no_input,
    },
    Def {
        name: "chess",
        label: "Looking at your chess record",
        description: "The Chess page: how many games the user won, lost and drew against Kakusei at each level (1 Foot soldier, \
                      2 Samurai, 3 General, 4 Warlord), how many two-player games they finished, how many ended in checkmate or \
                      resignation, and whether a game is in progress (its mode, level, the side they play and how many moves in). \
                      Never the moves of any game. Use for questions about their chess and which level to try next.",
        schema: no_input,
    },
    Def {
        name: "auto_clicker",
        label: "Looking at your auto clicker",
        description: "The Auto clicker page: the clicker's settings (time between clicks, a mouse button or a key, which button, \
                      single or double, holding it down, how many clicks, a time limit, at the mouse, a picked spot or how many \
                      spots in turn, putting the mouse back, random variation) and how many clicks a second its last run really \
                      made, the hotkeys, whether the stop corner is on, the play speed and times for recordings and how long each \
                      press lasts at least, what recordings keep (mouse moves, keys), how many recordings there are and how many \
                      steps, clicks, key presses and colour waits they hold in all, how many follow the window they were made in, \
                      how often they've been played, what's running now, and Roblox stay-awake (on or off, how often it nudges Roblox, how, how many Roblox windows are open and \
                      how many nudges since Kakusei started), and auto-spin (how it spins, whether the spin button and the boxes \
                      are set, how many names and rarities are on its lists, the wait, the most spins, its stops and alerts, and \
                      how many spins its last run took and whether it got one). Never which key it presses or recordings pressed, \
                      where anything was clicked, which app a recording follows, recording names, what's on the auto-spin lists or what the boxes read. Use for questions about \
                      setting up the clicker, recordings, auto-spin or keeping Roblox from kicking them.",
        schema: no_input,
    },
    Def {
        name: "life_game",
        label: "Looking at your Kakusei Life game",
        description: "Kakusei Life, the life game on the Life page: the life being played (world, name and family name, age, \
                      birth year, action and social points left this year, alive or how they died, best power tier 1-10 or 11 for divine, best universal power, people (race), the town \
                      they're in, title, path and rank, stats, training skills, skills and traits with levels, wounds and \
                      conditions, gear, Will awakenings, techniques and mastery, renown, wins and losses, generation, how \
                      many past lives the soul has, karma, how it started, its what-if twists, worlds it broke out of, the \
                      gods it's closest to, its judgment once dead, which ages a time loop could go back to, how many \
                      followers are on its team (a count, no names), how far it has studied the seams of the world toward \
                      a Breach, worlds it unmade, its twelve element scores strongest first and which it opened by \
                      trying, whether it was spun or a god-mode start, its ambition and those fulfilled, how many \
                      notices are kept, the higher beings it has beaten in the ascent, the gods it made yield or slew, \
                      spells learned from beings, realms and worlds that gave it leave or accepted it, whether it's an \
                      intruder in its world (acceptance out of 10 and sealed abilities), its trade with skill in \
                      each, ore and star-iron, the roads to the Undying it has walked to the end, its grade and dread \
                      if it lingers as a Grudgebound, bodies worn, how safe a hidden death is (never where it is), its \
                      pact or contract and knots tied, seal mastery and whether it was taught, talismans carried and old prisons opened, whether it learned \
                      to move a soul, its born soul affinity, its taboo with the wardens, its vows, the family or clan it was born into, how often an admin's God's hand touched it, its breakthroughs and \
                      the bar to the next, brink surges, talent, the world arts it holds, its rivals by trait, age and power on the world's own scale (never \
                      names), rivals beaten, awakenings sensed and how far it is in its world's story), the soul's legacy (open worlds, legacy points, soul karma, perks \
                      bought, time-loop charges, recent judgments, unmade worlds and lives until each grows back, worlds \
                      ever unmade, feats earned and the size of its skill collection) and \
                      the graveyard (how many lives ended and the five best, with their universal rank and best skills). \
                      Never the life's story log or the text of its notices. Use for questions about their game, what \
                      to train, fuse or read next, or how a world's power works.",
        schema: no_input,
    },
    Def {
        name: "calendar",
        label: "Looking at your calendar",
        description: "The Calendar page: the time on the user's PC now, how many events their calendar has (and how many repeat), \
                      and for each of the next seven days how many events there are and when they're busy (start and end times, or all day). \
                      Times only: never event names, places, notes or private events, and nothing from the Journal.",
        schema: no_input,
    },
    Def {
        name: "books",
        label: "Looking at your writing",
        description: "The Books page: how many books the user is writing (and how many are in its Trash), their total words, \
                      chapters and notes, words written today, their writing streak in days, how many books have a daily goal, \
                      and whether a co-writing session on their network is on (hosting or joined) with how many people. \
                      Counts only: never book or chapter titles, author names, notes, the text itself, or co-writers' names or addresses.",
        schema: no_input,
    },
    Def {
        name: "app_look",
        label: "Looking at Kakusei's look",
        description: "Kakusei's own look from the Looks page: theme, accent colours, corners, button style, glass panels, \
                      font and reading font, wallpaper (none, a live scene, or the user's own picture or video), how dark, blurred and solid it is, and whether it moves. \
                      Use for questions about changing how Kakusei looks.",
        schema: no_input,
    },
];

impl ToolRunner for KakuseiTools {
    fn definitions(&self) -> Value {
        Value::Array(
            DEFS.iter()
                .map(|d| {
                    json!({
                        "name": d.name,
                        "description": d.description,
                        "input_schema": (d.schema)(),
                        "eager_input_streaming": true,
                    })
                })
                .collect(),
        )
    }

    fn label(&self, name: &str) -> String {
        DEFS.iter().find(|d| d.name == name).map(|d| d.label).unwrap_or("Looking something up").to_string()
    }

    fn run(&self, name: &str, input: &Value) -> Result<String, String> {
        let input = input.as_object().cloned().unwrap_or_default();
        let value = match name {
            "scan_pc" => compact_scan(&crate::scan()),
            "optimization_plan" => plan_for_claude(&crate::optimize::plan_now()),
            "check_network" => compact_network(&crate::network::check()),
            "check_route" => {
                let server = match input.get("server") {
                    None | Some(Value::Null) => None,
                    Some(Value::String(s)) => Some(s.clone()),
                    Some(_) => return Err("`server` must be text.".into()),
                };
                route_for_claude(&crate::network::trace::check(server.as_deref())?)
            }
            "vpn_overview" => vpn_for_claude(&crate::network::vpn::status()),
            "playstation_overview" => json!({
                "controllers": crate::playstation::controllers(),
                "remotePlay": crate::playstation::remote_play(),
            }),
            "game_settings" => to_json(&crate::games::statuses()),
            "retro_games" => retro_for_claude(&crate::retro::status()),
            "pokemon_party" => {
                let wanted = match input.get("game") {
                    None | Some(Value::Null) => None,
                    Some(Value::String(t)) => Some(t.trim().to_string()),
                    Some(_) => return Err("`game` must be a game's title.".into()),
                };
                let status = crate::retro::status();
                let games: Vec<&crate::retro::GameView> =
                    status.systems.iter().flat_map(|s| s.games.iter()).filter(|g| g.pokemon.is_some()).collect();
                match pick_pokemon_game(&games, wanted.as_deref()) {
                    Ok(g) => party_for_claude(&crate::retro::pokemon::view(&g.id)?),
                    Err(v) => v,
                }
            }
            "storage_overview" => storage(),
            "list_devices" => devices_for_claude(crate::devices::dashboard()),
            "recent_problems" => to_json(&crate::admin::recent_problems(days(&input)?)?),
            "installed_apps" => {
                let search = match input.get("search") {
                    None | Some(Value::Null) => None,
                    Some(Value::String(s)) => Some(s.to_lowercase()),
                    Some(_) => return Err("`search` must be text.".into()),
                };
                let apps: Vec<_> = crate::admin::installed_apps()?
                    .into_iter()
                    .filter(|a| {
                        search.as_deref().is_none_or(|s| {
                            a.name.to_lowercase().contains(s) || a.publisher.as_deref().unwrap_or("").to_lowercase().contains(s)
                        })
                    })
                    .collect();
                json!({ "count": apps.len(), "apps": apps })
            }
            "security_overview" => to_json(&crate::admin::security()?),
            "music" => json!({ "onThisPc": crate::music::summary(), "spotify": crate::spotify::summary() }),
            "app_look" => look_for_claude(&crate::looks::status().look),
            "dojo" => crate::dojo::for_claude(),
            "chess" => crate::chess::for_claude(),
            "auto_clicker" => crate::clicker::for_claude(),
            "life_game" => crate::life::for_claude(),
            "calendar" => crate::calendar::for_claude(crate::calendar::date::local_now()),
            "books" => json!({
                "writing": crate::books::for_claude(&crate::dojo::utc_today()),
                "coWriting": crate::books::share::for_claude(),
            }),
            "journal_status" => crate::journal::summary(),
            "change_history" => changes_for_claude(&crate::changes::list()?),
            "roblox_game" => {
                let status = crate::roblox::status();
                let (overview, bans) = if status.link.is_none() {
                    (None, None)
                } else {
                    let bans = status.has_key.then(|| crate::roblox::bans().map(|b| to_json(&b)));
                    (Some(crate::roblox::overview().map(|o| to_json(&o))), bans)
                };
                roblox_for_claude(to_json(&status), overview, bans)
            }
            "roblox_library_code" => match input.get("file") {
                None | Some(Value::Null) => to_json(&crate::roblox::library::info()),
                Some(Value::String(name)) => library_file(name)?,
                Some(_) => return Err("`file` must be text.".into()),
            },
            _ => return Err(format!("There's no tool called {name}.")),
        };
        serde_json::to_string(&value).map_err(|e| e.to_string())
    }
}

fn days(input: &Map<String, Value>) -> Result<u32, String> {
    match input.get("days") {
        None | Some(Value::Null) => Ok(7),
        Some(v) => v
            .as_u64()
            .filter(|d| (1..=30).contains(d))
            .map(|d| d as u32)
            .ok_or_else(|| "`days` must be a whole number from 1 to 30.".to_string()),
    }
}

fn to_json<T: serde::Serialize>(v: &T) -> Value {
    serde_json::to_value(v).unwrap_or(Value::Null)
}

/// Drops what Claude doesn't need (raw samples, UI wiring) to keep it short.
fn slim_findings(v: &mut Value) {
    if let Some(list) = v.get_mut("findings").and_then(Value::as_array_mut) {
        for f in list {
            if let Some(o) = f.as_object_mut() {
                let fixable = o.get("action").is_some_and(|a| !a.is_null());
                let shortcut = o.remove("shortcut").and_then(|s| s.get("label").cloned());
                o.remove("action");
                o.remove("id");
                o.insert("oneClickFixInKakusei".into(), Value::Bool(fixable));
                if let Some(s) = shortcut {
                    o.insert("settingsButton".into(), s);
                }
            }
        }
    }
}

fn strip_keys(v: &mut Value, keys: &[&str]) {
    match v {
        Value::Object(o) => {
            for k in keys {
                o.remove(*k);
            }
            for child in o.values_mut() {
                strip_keys(child, keys);
            }
        }
        Value::Array(a) => a.iter_mut().for_each(|c| strip_keys(c, keys)),
        _ => {}
    }
}

pub(crate) fn compact_scan(r: &crate::ScanReport) -> Value {
    let mut v = to_json(r);
    slim_findings(&mut v);
    if let Some(s) = v.get_mut("snapshot").and_then(Value::as_object_mut) {
        if let Some(p) = s.get_mut("processes").and_then(Value::as_array_mut) {
            p.truncate(12);
        }
        if let Some(items) = s.get_mut("startupItems").and_then(Value::as_array_mut) {
            for i in items {
                if let Some(o) = i.as_object_mut() {
                    o.remove("id");
                    o.remove("command");
                }
            }
        }
    }
    // playerExe is a path under the user's own folder; Claude doesn't need it.
    strip_keys(&mut v, &["collectedAtUnix", "scanDurationMs", "appVersion", "playerExe"]);
    v
}

/// The plan without the internal step data (startup ids, display device names).
pub(crate) fn plan_for_claude(p: &crate::optimize::Plan) -> Value {
    let mut v = to_json(p);
    if let Some(items) = v.get_mut("items").and_then(Value::as_array_mut) {
        for i in items.iter_mut().filter_map(Value::as_object_mut) {
            i.remove("step");
        }
    }
    strip_keys(&mut v, &["shortcut"]);
    v
}

pub(crate) fn compact_network(r: &crate::network::NetworkReport) -> Value {
    let mut v = to_json(r);
    slim_findings(&mut v);
    strip_keys(&mut v, &["samples", "scannedAtUnix", "scanDurationMs", "appVersion"]);
    v
}

/// The route check for Claude: the time each part adds and the verdict.
/// The hops' addresses stay out (they can point to the user's provider and area).
pub(crate) fn route_for_claude(r: &crate::network::trace::RouteReport) -> Value {
    json!({
        "target": r.target,
        "reached": r.reached,
        "viaVpn": r.via_vpn,
        "hops": r.hops.len(),
        "hopsAnswering": r.hops.iter().filter(|h| h.ms.is_some()).count(),
        "homeMs": r.home_ms,
        "providerMs": r.provider_ms,
        "totalMs": r.total_ms,
        "lagStartsAt": r.spot,
        "title": r.title,
        "detail": r.detail,
        "vpn": r.vpn,
        "vpnDetail": r.vpn_detail,
    })
}

/// VPNs for Claude: app names (products) and counts. The names of Windows VPN
/// connections are the user's own (often a workplace), so they stay out.
pub(crate) fn vpn_for_claude(s: &crate::network::vpn::VpnStatus) -> Value {
    let summary = |p: &Option<crate::network::vpn::PingSummary>| {
        p.as_ref().map(|p| {
            json!({ "atUnix": p.at_unix, "pingMs": p.ping_ms, "jitterMs": p.jitter_ms, "lossPercent": p.loss_percent, "robloxMs": p.roblox_ms })
        })
    };
    let active = s.active.as_ref().map(|a| {
        if s.connections.iter().any(|c| &c.name == a) { "a Windows VPN connection".to_string() } else { a.clone() }
    });
    json!({
        "windowsVpnConnections": s.connections.len(),
        "windowsVpnConnected": s.connections.iter().filter(|c| c.connected).count(),
        "vpnApps": s.apps.iter().map(|a| json!({ "name": a.name, "connected": a.connected })).collect::<Vec<_>>(),
        "trafficGoesThrough": active,
        "lastCheckWithVpn": summary(&s.with_vpn),
        "lastCheckWithoutVpn": summary(&s.without_vpn),
        "comparison": s.comparison,
    })
}

/// The device list without exact locations: those stay on the Devices page
/// and aren't sent to Anthropic. Claude only learns whether one is shared.
fn devices_for_claude(d: crate::devices::Dashboard) -> Value {
    let mut v = to_json(&d);
    if let Some(list) = v.get_mut("devices").and_then(Value::as_array_mut) {
        for dev in list {
            if let Some(r) = dev.get_mut("report").and_then(Value::as_object_mut) {
                let has = r.remove("location").is_some_and(|l| !l.is_null());
                r.insert("locationOnDevicesPage".into(), Value::Bool(has));
                r.remove("publicIp");
            }
        }
    }
    v
}

const MAX_BANS_FOR_CLAUDE: usize = 30;

/// The change log for Claude: what changed, when, and whether it can still be
/// undone. The undo data stays out: it holds private ban notes, earlier
/// data-store values, registry values and local folder paths.
pub(crate) fn changes_for_claude(records: &[crate::changes::ChangeRecord]) -> Value {
    let list: Vec<Value> = records
        .iter()
        .map(|r| {
            json!({
                "title": r.title,
                "detail": r.detail,
                "appliedAtUnix": r.applied_at_unix,
                "canUndo": r.undo.is_some() && r.undone_at_unix.is_none() && !r.expired,
                "undoUntilUnix": r.undo_until_unix,
                "undoneAtUnix": r.undone_at_unix,
            })
        })
        .collect();
    json!({ "count": list.len(), "changes": list })
}

/// The linked game for Claude. Local folder paths (they hold the Windows
/// user name), the key's last characters and the private notes the owner
/// wrote about banned players stay out.
pub(crate) fn roblox_for_claude(status: Value, overview: Option<Result<Value, String>>, bans: Option<Result<Value, String>>) -> Value {
    let link = &status["link"];
    if link.is_null() {
        return json!({
            "linked": false,
            "howToLink": "Kakusei's Roblox page → My game → paste the game's link from the Roblox website.",
            "library": status["library"],
        });
    }
    let mut permissions = link["permissions"].clone();
    if let Some(o) = permissions.as_object_mut() {
        o.remove("checkedUnix");
    }
    let rojo = match status["rojo"].as_object() {
        None => json!("No Rojo project chosen yet (Roblox page → Luau library)."),
        Some(r) => json!({
            "name": r.get("name"),
            "foundServerScripts": r.get("serverDir").is_some_and(|d| !d.is_null()),
            "foundPlayerScripts": r.get("clientDir").is_some_and(|d| !d.is_null()),
            "installed": r.get("installed"),
            "notes": r.get("notes"),
        }),
    };
    let overview = match overview {
        Some(Ok(mut v)) => {
            if let Some(d) = v.pointer_mut("/game/description") {
                let text: String = d.as_str().unwrap_or_default().chars().take(400).collect();
                *d = Value::String(text);
            }
            v
        }
        Some(Err(e)) => json!({ "error": e }),
        None => Value::Null,
    };
    let bans = match bans {
        None => json!("Needs an API key with User Restrictions access."),
        Some(Err(e)) => json!({ "error": e }),
        Some(Ok(mut v)) => {
            strip_keys(&mut v, &["privateReason"]);
            let list = v.as_array().cloned().unwrap_or_default();
            json!({
                "count": list.len(),
                "list": list.iter().take(MAX_BANS_FOR_CLAUDE).collect::<Vec<_>>(),
                "listIsCut": list.len() > MAX_BANS_FOR_CLAUDE,
            })
        }
    };
    json!({
        "linked": true,
        "game": {
            "name": link["name"],
            "placeId": link["placeId"],
            "universeId": link["universeId"],
            "creator": link["creatorName"],
            "creatorType": link["creatorType"],
        },
        "apiKey": { "saved": status["hasKey"], "permissions": permissions },
        "library": { "newestVersion": status["library"]["version"], "rojoProject": rojo },
        "overview": overview,
        "bans": bans,
    })
}

fn library_file(name: &str) -> Result<Value, String> {
    let f = crate::roblox::library::FILES
        .iter()
        .find(|f| f.name == name)
        .ok_or_else(|| format!("The Kakusei library has no file called {name}."))?;
    let place = match f.side {
        crate::roblox::library::Side::Server => "ServerScriptService (the project's server scripts folder), in a Kakusei folder",
        crate::roblox::library::Side::Client => "StarterPlayerScripts (the project's client scripts folder), in a Kakusei folder",
    };
    Ok(json!({ "file": f.name, "about": f.about, "installedIn": place, "ownersToEdit": f.yours, "code": f.text }))
}

fn storage() -> Value {
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let gb = |b: u64| (b as f64 / 1e9 * 10.0).round() / 10.0;
    let drives: Vec<Value> = disks
        .list()
        .iter()
        .filter(|d| d.total_space() > 0)
        .map(|d| {
            json!({
                "drive": d.mount_point().display().to_string(),
                "sizeGb": gb(d.total_space()),
                "freeGb": gb(d.available_space()),
                "freePercent": (d.available_space() as f64 / d.total_space() as f64 * 100.0).round(),
            })
        })
        .collect();
    let scan = crate::cleanup::scan();
    let mut cleanup = to_json(&scan);
    if let Some(cats) = cleanup.get_mut("categories").and_then(Value::as_array_mut) {
        for c in cats {
            if let Some(o) = c.as_object_mut() {
                if let Some(items) = o.get_mut("items").and_then(Value::as_array_mut) {
                    items.truncate(5);
                }
                o.remove("locations");
                o.remove("shortcut");
                o.remove("defaultSelected");
            }
        }
    }
    json!({ "drives": drives, "cleanup": cleanup })
}

/// The retro games page without file paths: the games folder's place and
/// the games' paths in it stay on the PC.
fn retro_for_claude(s: &crate::retro::RetroStatus) -> Value {
    let mut played: Vec<&crate::retro::GameView> = s.systems.iter().flat_map(|sys| &sys.games).filter(|g| g.last_played.is_some()).collect();
    played.sort_by_key(|g| std::cmp::Reverse(g.last_played));
    let recent: Vec<&String> = played.iter().take(4).map(|g| &g.title).collect();
    json!({
        "title": s.title,
        "detail": s.detail,
        "gamesFolderChosen": s.library.is_some(),
        "unplacedFiles": s.library.as_ref().map(|l| l.unknown.len()).unwrap_or(0),
        "systems": s.systems.iter().map(|sys| json!({
            "system": sys.name,
            "games": sys.games.len(),
            "titles": sys.games.iter().take(30).map(|g| &g.title).collect::<Vec<_>>(),
            "playsWith": sys.plays_with,
            "getEmulator": sys.get.as_ref().map(|g| &g.name),
            "notes": sys.notes,
            "kakuseisWindow": sys.window_plays,
            "kakuseisWindowHasCore": sys.window_core.is_some(),
            "playInKakuseisWindow": sys.games.iter().filter(|g| g.window).take(30).map(|g| &g.title).collect::<Vec<_>>(),
            "cheatsOn": sys.games.iter().filter(|g| g.cheats_on > 0).map(|g| json!({ "game": g.title, "cheats": g.cheats_on })).collect::<Vec<_>>(),
            "patchesOn": sys.games.iter().filter(|g| g.patches_on > 0).map(|g| json!({ "game": g.title, "patches": g.patches_on })).collect::<Vec<_>>(),
            "creaturesOn": sys.games.iter().filter(|g| g.creatures_on > 0).map(|g| json!({ "game": g.title, "creatures": g.creatures_on })).collect::<Vec<_>>(),
            "pokemonGames": sys.games.iter().filter(|g| g.pokemon.is_some()).map(|g| &g.title).collect::<Vec<_>>(),
            "saveBackups": sys.games.iter().filter(|g| g.backups > 0).map(|g| json!({ "game": g.title, "backups": g.backups })).collect::<Vec<_>>(),
        })).collect::<Vec<_>>(),
        "recentlyPlayed": recent,
        "builtInEmulator": {
            "inThisCopy": s.builtin.available,
            "on": s.builtin.on,
            "emulator": format!("mGBA {}", s.builtin.version),
            "plays": s.builtin.systems,
        },
        "adminModeInThisCopy": s.admin_password,
        "familyControlsKeepGamesInKakuseisWindow": s.window_only,
        "emulators": s.emulators.iter().map(|e| json!({
            "name": e.name,
            "found": e.found,
            "version": e.version,
            "plays": e.systems,
            "note": e.note,
        })).collect::<Vec<_>>(),
        "gbStudioInstalled": s.gb_studio.installed,
    })
}

/// The Pokémon game `wanted` names (or the only one), or what to say instead.
fn pick_pokemon_game<'a>(games: &[&'a crate::retro::GameView], wanted: Option<&str>) -> Result<&'a crate::retro::GameView, Value> {
    let titles: Vec<&str> = games.iter().map(|g| g.title.as_str()).collect();
    let key = |t: &str| t.to_lowercase().replace('é', "e");
    let found = match wanted {
        Some(w) if !w.is_empty() => games.iter().find(|g| key(&g.title) == key(w)).or_else(|| games.iter().find(|g| key(&g.title).contains(&key(w)))),
        _ if games.len() == 1 => games.first(),
        _ => None,
    };
    found.copied().ok_or_else(|| {
        if games.is_empty() {
            json!({ "pokemonGames": titles, "note": "There are no Pokémon games Kakusei can read in the games folder (it reads Red, Blue, Yellow, Ruby, Sapphire, Emerald, FireRed and LeafGreen, unzipped)." })
        } else {
            json!({ "pokemonGames": titles, "note": "Say which game with `game`." })
        }
    })
}

/// A save's party without the trainer's name and ID or any path.
fn party_for_claude(s: &crate::retro::pokemon::PokemonSave) -> Value {
    let gen3 = s.generation == 3;
    json!({
        "game": s.game_name,
        "saveFound": s.save_found,
        "problem": s.problem,
        "openNow": s.busy.is_some(),
        "party": s.party.as_ref().map(|p| p.mons.iter().map(|m| {
            let mut v = json!({
                "nickname": m.nickname,
                "species": m.species_name,
                "level": m.level,
                "egg": m.egg,
                "readable": m.editable || m.egg,
                "moves": m.moves.iter().map(|x| json!({ "name": x.name, "pp": x.pp, "maxPp": x.max_pp })).collect::<Vec<_>>(),
                "stats": m.stats.iter().map(|st| json!({
                    "stat": st.name,
                    "value": st.value,
                    if gen3 { "iv" } else { "dv" }: st.iv,
                    if gen3 { "ev" } else { "statExp" }: st.ev,
                })).collect::<Vec<_>>(),
            });
            if gen3 {
                v["nature"] = json!(m.nature);
                v["heldItem"] = json!(m.item_name);
                v["pokeBall"] = json!(m.ball_name);
                v["shiny"] = json!(m.shiny);
                v["gender"] = json!(m.gender);
            }
            v
        }).collect::<Vec<_>>()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn route_and_vpn_for_claude_leave_out_addresses_and_connection_names() {
        let r = route_for_claude(&crate::network::trace::sample_report());
        let text = r.to_string();
        assert!(!text.contains("192.168.1.1") && !text.contains("68.86."), "{text}");
        assert_eq!(r["providerMs"], json!(14.0));
        assert_eq!(r["lagStartsAt"], json!("nowhere"));

        let mut s = crate::network::vpn::sample_status();
        s.connections[0].connected = true;
        s.active = Some(s.connections[0].name.clone());
        let v = vpn_for_claude(&s).to_string();
        assert!(!v.contains("Work VPN"), "{v}");
        assert!(v.contains("Proton VPN") && v.contains("a Windows VPN connection") && v.contains("The VPN adds 21 ms"), "{v}");
    }

    #[test]
    fn game_settings_for_claude_leave_out_file_paths() {
        let text = to_json(&crate::games::sample_statuses()).to_string();
        assert!(text.contains("Epic's competitive settings guide") && text.contains("Maximum Frame Rate"), "{text}");
        assert!(!text.contains("AppData") && !text.contains("GameUserSettings") && !text.contains("GlobalBasicSettings"), "{text}");
    }

    #[test]
    fn retro_games_for_claude_leave_out_paths() {
        let v = retro_for_claude(&crate::retro::sample_status());
        let text = v.to_string();
        assert!(text.contains("Tobu Tobu Girl Deluxe") && text.contains("mGBA") && text.contains("Core Downloader"), "{text}");
        assert!(!text.contains("D:\\\\Games") && !text.contains("Retro\\\\") && !text.contains(".gbc") && !text.contains("Program Files"), "{text}");
        assert_eq!(v["gamesFolderChosen"], json!(true));
        let gba = v["systems"].as_array().unwrap().iter().find(|s| s["system"] == "Game Boy Advance").unwrap();
        assert_eq!(gba["pokemonGames"], json!(["Pokemon Emerald"]));
        assert_eq!(gba["kakuseisWindow"], json!(true));
        assert_eq!(gba["patchesOn"], json!([{ "game": "Goodboy Galaxy (Demo)", "patches": 1 }]));
        // Only how many creatures are on: never their names or pictures.
        assert_eq!(gba["creaturesOn"], json!([{ "game": "Pokemon Emerald", "creatures": 1 }]));
        assert!(!text.contains("Pyrokit"));
        assert_eq!(v["familyControlsKeepGamesInKakuseisWindow"], json!(false));
        assert!(!text.contains("82000") && !text.contains("lines"), "no cheat codes: {text}");
        assert_eq!(gba["saveBackups"], json!([{ "game": "Pokemon Emerald", "backups": 12 }]));
        assert_eq!(v["recentlyPlayed"], json!(["Pokemon Emerald", "Tobu Tobu Girl Deluxe", "uCity"]), "newest first, titles only");
        assert_eq!(v["builtInEmulator"], json!({ "inThisCopy": true, "on": false, "emulator": "mGBA 0.10.5", "plays": ["Game Boy", "Game Boy Color", "Game Boy Advance"] }));
    }

    #[test]
    fn pokemon_party_for_claude_leaves_out_the_trainer() {
        let sample = crate::retro::pokemon::sample();
        let v = party_for_claude(&sample.save);
        let text = v.to_string();
        assert!(!text.contains("MAY") && !text.contains("24369") && !text.contains(".gba") && !text.contains(".sav"), "{text}");
        assert_eq!(v["game"], json!("Pokémon Emerald"));
        let mons = v["party"].as_array().unwrap();
        assert_eq!(mons.len(), 4);
        assert_eq!(mons[0]["species"], json!("Swampert"));
        assert_eq!(mons[0]["nature"], json!("Adamant"));
        assert_eq!(mons[0]["heldItem"], json!("Leftovers"));
        assert_eq!(mons[0]["stats"][0], json!({ "stat": "HP", "value": 134, "iv": mons[0]["stats"][0]["iv"], "ev": 12 }));
        assert_eq!(mons[3]["shiny"], json!(true));
        assert_eq!(mons[3]["pokeBall"], json!("Luxury Ball"));

        let status = crate::retro::sample_status();
        let games: Vec<&crate::retro::GameView> = status.systems.iter().flat_map(|s| s.games.iter()).filter(|g| g.pokemon.is_some()).collect();
        assert_eq!(pick_pokemon_game(&games, None).unwrap().title, "Pokemon Emerald");
        assert_eq!(pick_pokemon_game(&games, Some("pokémon emerald")).unwrap().title, "Pokemon Emerald");
        assert_eq!(pick_pokemon_game(&games, Some("emerald")).unwrap().title, "Pokemon Emerald");
        assert_eq!(pick_pokemon_game(&games, Some("Red")).unwrap_err()["pokemonGames"], json!(["Pokemon Emerald"]));
        assert!(pick_pokemon_game(&[], None).unwrap_err()["note"].as_str().unwrap().contains("no Pokémon games"));
    }

    #[test]
    fn change_history_for_claude_leaves_out_undo_data() {
        use crate::changes::{ChangeRecord, UndoData};
        let restriction = crate::roblox::Restriction {
            active: true,
            start_time: None,
            duration_secs: Some(86_400),
            display_reason: "Exploiting".into(),
            private_reason: "Flew over the lobby, reported by 3 players".into(),
            exclude_alt_accounts: false,
            inherited: false,
        };
        let mut undone = ChangeRecord::new("Banned @builderman from SkyRush for 1 day", Some("Reason shown: Exploiting".into()), None);
        undone.undo = Some(UndoData::RobloxRestriction { universe_id: 1, user_id: 156, restriction });
        undone.undone_at_unix = Some(1_800_000_000);
        let records = vec![
            undone,
            ChangeRecord::new(
                "Changed PlayerData › Player_156 in SkyRush",
                None,
                Some(UndoData::RobloxEntry { universe_id: 1, data_store: "PlayerData".into(), entry: "Player_156".into(), previous: json!({ "coins": 777_123 }), etag: None }),
            ),
            ChangeRecord::new(
                "Installed the Kakusei library in SkyRush",
                None,
                Some(UndoData::RobloxLibrary {
                    written: vec![r"C:\Users\alex\Projects\SkyRush\src\server\Kakusei\Start.server.luau".into()],
                    backup_dir: Some(r"C:\Users\alex\AppData\Roaming\Kakusei\roblox-backups\1".into()),
                }),
            ),
        ];
        let v = changes_for_claude(&records);
        let text = v.to_string();
        assert_eq!(v["count"], 3);
        assert!(text.contains("Banned @builderman"), "{text}");
        for private in ["Flew over", "777123", "alex", "roblox-backups", "undo\""] {
            assert!(!text.contains(private), "{private} leaked: {text}");
        }
        assert_eq!(v["changes"][0]["canUndo"], false, "already undone");
        assert_eq!(v["changes"][1]["canUndo"], true);
    }

    #[test]
    fn plan_for_claude_leaves_out_the_wiring() {
        let report = crate::report_for(crate::sample::sample_snapshot(), std::time::Duration::ZERO);
        let clean = crate::cleanup::CleanupScan {
            categories: vec![],
            total_bytes: 0,
            held: Default::default(),
            hold_recommended: true,
        };
        let v = plan_for_claude(&crate::optimize::plan(&report, &clean, &[]));
        let text = v.to_string();
        assert!(v["items"].as_array().is_some_and(|i| !i.is_empty()));
        assert!(text.contains("Turn off background recording"), "{text}");
        assert!(!text.contains("\"step\"") && !text.contains("hkcu-run") && !text.contains("DISPLAY1"), "{text}");
        assert!(v["manual"].as_array().is_some_and(|m| !m.is_empty()));
    }

    #[test]
    fn an_expired_cleanup_is_not_undoable_for_claude() {
        use crate::changes::{ChangeRecord, UndoData};
        let mut r = ChangeRecord::new("Cleaned up 2.1 GB", None, Some(UndoData::CleanupHolding { batch: "b1-0".into() }));
        r.expired = true;
        let v = changes_for_claude(&[r]);
        assert_eq!(v["changes"][0]["canUndo"], false);
        assert!(!v.to_string().contains("b1-0"));
    }

    #[test]
    fn music_and_look_for_claude_leave_out_files_and_folders() {
        let look = crate::looks::Look { wallpaper: "picture".into(), file: Some("my-holiday-photo.jpg".into()), ..Default::default() };
        let v = look_for_claude(&look).to_string();
        assert!(!v.contains("my-holiday-photo"), "{v}");
        assert!(v.contains("\"wallpaper\":\"picture\""));
        let m = crate::music::MusicSummary { folders: 2, songs: 30, hours: 1.5, artists: 4, playlists: vec![("Gaming".into(), 12)] };
        let v = serde_json::to_string(&m).unwrap();
        assert!(v.contains("Gaming") && !v.contains('\\') && !v.contains(":/"), "{v}");
    }

    #[test]
    fn the_journal_tool_says_only_whether_it_is_locked() {
        crate::changes::tests::with_temp_data_dir(|| {
            let none: Value = serde_json::from_str(&KakuseiTools.run("journal_status", &json!({})).unwrap()).unwrap();
            assert_eq!((none["setUp"].clone(), none["unlocked"].clone()), (json!(false), json!(false)));
            crate::journal::set_up("correct horse battery").unwrap();
            let entry = crate::journal::EntryInput {
                id: None,
                kind: crate::journal::Kind::Journal,
                title: "Secret plans".into(),
                body: "The treasure is under the oak".into(),
                tags: vec!["private".into()],
                pinned: false,
                mood: Some(2),
                day: None,
            };
            crate::journal::save_entry(entry).unwrap();
            let text = KakuseiTools.run("journal_status", &json!({})).unwrap();
            crate::journal::lock();
            assert!(!text.contains("Secret") && !text.contains("treasure") && !text.contains("private") && !text.contains("horse"), "{text}");
            let open: Value = serde_json::from_str(&text).unwrap();
            assert_eq!((open["setUp"].clone(), open["unlocked"].clone()), (json!(true), json!(true)));
        });
    }

    #[test]
    fn the_books_tool_gives_counts_not_words() {
        crate::changes::tests::with_temp_data_dir(|| {
            let day = crate::dojo::utc_today();
            let b = crate::books::create("The Hidden Door", "Quill Penrose", &day).unwrap();
            let doc = json!({"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Marigold whispered the password."}]}]});
            crate::books::save_chapter(&b.id, &b.chapters[0].id, &doc, &day).unwrap();
            crate::books::save_note(&b.id, None, "character", "Marigold", "Keeps the lighthouse key.", &day).unwrap();
            let text = KakuseiTools.run("books", &json!({})).unwrap();
            for secret in ["Hidden", "Quill", "Penrose", "Marigold", "whispered", "lighthouse", "Chapter 1"] {
                assert!(!text.contains(secret), "{secret} leaked: {text}");
            }
            let v: Value = serde_json::from_str(&text).unwrap();
            assert_eq!((v["writing"]["books"].clone(), v["writing"]["totalWords"].clone()), (json!(1), json!(4)));
            assert_eq!((v["writing"]["notes"].clone(), v["writing"]["wordsToday"].clone()), (json!(1), json!(4)));
            assert_eq!(v["coWriting"]["mode"], "off");
        });
    }

    #[test]
    fn the_calendar_tool_gives_times_not_names() {
        crate::changes::tests::with_temp_data_dir(|| {
            crate::journal::lock();
            let (today, _) = crate::calendar::date::local_now();
            let day = crate::calendar::date::fmt_day(today);
            let ev = |title: &str, private: bool| crate::calendar::EventInput {
                id: None,
                title: title.into(),
                all_day: false,
                start: format!("{day}T15:00"),
                end: format!("{day}T16:00"),
                colour: String::new(),
                location: "Harley Street".into(),
                notes: "Bring the referral letter".into(),
                repeat: None,
                reminders: vec![],
                private,
            };
            crate::calendar::save(ev("Dentist with Dr Mo", false)).unwrap();
            crate::journal::set_up("correct horse battery").unwrap();
            crate::calendar::save(crate::calendar::EventInput { start: format!("{day}T18:00"), end: format!("{day}T19:00"), ..ev("Therapy", true) }).unwrap();
            let text = KakuseiTools.run("calendar", &json!({})).unwrap();
            crate::journal::lock();
            for secret in ["Dentist", "Dr Mo", "Harley", "referral", "Therapy", "18:00"] {
                assert!(!text.contains(secret), "{secret} leaked: {text}");
            }
            let v: Value = serde_json::from_str(&text).unwrap();
            assert_eq!(v["nextSevenDays"][0]["busy"][0]["from"], format!("{day}T15:00"));
            assert_eq!(v["nextSevenDays"][0]["events"], 1);
        });
    }

    #[test]
    fn definitions_are_well_formed() {
        let defs = KakuseiTools.definitions();
        let list = defs.as_array().unwrap();
        assert_eq!(list.len(), DEFS.len());
        let mut names = std::collections::HashSet::new();
        for d in list {
            let name = d["name"].as_str().unwrap();
            assert!(names.insert(name), "duplicate tool {name}");
            assert!(name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'));
            assert_eq!(d["input_schema"]["type"], "object");
            assert!(d["description"].as_str().unwrap().len() > 40);
        }
    }

    #[test]
    fn validates_inputs() {
        let empty = Map::new();
        assert_eq!(days(&empty), Ok(7));
        let mut m = Map::new();
        m.insert("days".into(), json!(3));
        assert_eq!(days(&m), Ok(3));
        for bad in [json!(0), json!(31), json!("7"), json!(2.5)] {
            m.insert("days".into(), bad);
            assert!(days(&m).is_err());
        }
        assert!(KakuseiTools.run("installed_apps", &json!({ "search": 5 })).is_err());
        assert!(KakuseiTools.run("format_disk", &json!({})).is_err());
    }

    #[test]
    fn compact_scan_drops_wiring_and_keeps_findings() {
        let r = crate::report_for(crate::sample::sample_snapshot(), std::time::Duration::from_millis(1));
        let v = compact_scan(&r);
        let f = &v["findings"][0];
        assert!(f.get("action").is_none() && f.get("id").is_none());
        assert!(f.get("oneClickFixInKakusei").is_some());
        assert!(v["snapshot"]["processes"].as_array().unwrap().len() <= 12);
        assert!(serde_json::to_string(&v).unwrap().len() < 24_000);
        assert!(r.snapshot.roblox.as_ref().is_some_and(|x| x.player_exe.is_some()));
        assert!(v["snapshot"]["roblox"].is_object() && v["snapshot"]["roblox"].get("playerExe").is_none());
    }

    #[test]
    fn roblox_game_for_claude_leaves_out_paths_key_and_private_notes() {
        let status = crate::roblox::sample_status();
        let overview = to_json(&crate::roblox::sample_overview());
        let bans = to_json(&crate::roblox::sample_bans());
        assert!(bans.to_string().contains("privateReason"), "the sample has a private note to strip");
        let v = roblox_for_claude(status.clone(), Some(Ok(overview)), Some(Ok(bans)));
        let text = v.to_string();
        assert_eq!(v["game"]["name"], "Sky Rush Obby");
        assert_eq!(v["bans"]["count"], 2);
        assert!(v["overview"]["servers"].as_array().is_some_and(|s| !s.is_empty()));
        assert_eq!(v["library"]["rojoProject"]["foundServerScripts"], true);
        assert!(!text.contains("privateReason") && !text.contains("Flew over"), "{text}");
        assert!(!text.contains("Qx7f") && !text.contains("keyHint"));
        assert!(!text.contains("Projects") && !text.contains("alex\\\\"), "no local paths: {text}");

        let failed = roblox_for_claude(status, Some(Err("Roblox is down".into())), None);
        assert_eq!(failed["overview"]["error"], "Roblox is down");
        assert!(failed["bans"].is_string());

        let unlinked = roblox_for_claude(json!({ "link": null, "library": { "version": "1" } }), None, None);
        assert_eq!(unlinked["linked"], false);
    }

    #[test]
    fn library_code_tool() {
        let list: Value = serde_json::from_str(&KakuseiTools.run("roblox_library_code", &json!({})).unwrap()).unwrap();
        assert!(list["files"].as_array().unwrap().len() >= 10);
        let one: Value = serde_json::from_str(&KakuseiTools.run("roblox_library_code", &json!({ "file": "SafeData.luau" })).unwrap()).unwrap();
        assert!(one["code"].as_str().unwrap().starts_with("--!strict"));
        assert!(KakuseiTools.run("roblox_library_code", &json!({ "file": "../../secrets.txt" })).is_err());
        assert!(KakuseiTools.run("roblox_library_code", &json!({ "file": 3 })).is_err());
    }

    #[test]
    fn device_locations_are_not_sent_to_claude() {
        let d = crate::devices::sample_dashboard(1_800_000_000);
        assert!(d.devices.iter().any(|v| v.report.location.is_some()), "sample has a location to strip");
        let v = devices_for_claude(d);
        let text = v.to_string();
        assert!(!text.contains("\"lat\"") && !text.contains("47.6"), "{text}");
        assert!(!text.contains("203.0.113.42"), "the public IP address itself stays out");
        assert!(text.contains("\"locationOnDevicesPage\":true"));
    }
}
