# Kakusei 覚醒

**Awaken your PC's true power.** Find out why your PC lags, in plain English, and fix it.

*Kakusei (覚醒) is Japanese for "awakening": the moment in an anime when the hero unlocks the power they had all along. Most laggy PCs are the same: a 165 Hz monitor running at 60 Hz, a CPU held back by a power setting, a dozen apps starting with Windows. Kakusei finds what's holding yours back. Until v0.2.1 it was called LagLens.*

![Kakusei scan results (sample data)](docs/screenshot.png)

Kakusei scans a Windows PC for the things that actually cause stutter, low FPS and a sluggish desktop, tells you what's wrong and why it matters, and fixes what it safely can with one click. Every fix can be undone. No fake "boost" buttons and no RAM-cleaner snake oil.

Since v0.4 you can also just ask: **Ask Kakusei** answers questions about your PC in plain English and explains code or error messages. There's an **Admin** page with a security check, crashes and errors and installed apps, and **My devices** keeps an eye on all your PCs with your own device key.

Since v0.5 Kakusei is also a toolkit for **your own Roblox game**: an admin panel (players, bans, saved data, live servers, announcements), the **Kakusei Luau library** installed straight into your Rojo project, and a Roblox lag fixer for players.

## What it does

**Scan** (read-only). Finds the problems below and gives each one a plain-English explanation and a 0–100 score.

**Fix** (one click, always undoable). Where a problem has a safe fix, its card gets a button. Kakusei explains exactly what will change and asks first:

| Fix | What it changes |
|---|---|
| Switch to max refresh rate | Sets the monitor to its highest refresh rate. Shows a 15-second "Keep this?" prompt and switches back on its own if you don't answer, in case the screen goes black |
| Turn on Game Mode | Windows Game Mode setting (current user) |
| Turn off background recording | Xbox Game Bar "Record what happened" |
| Switch to Balanced | Power plan, when it's on Power saver |
| Set Best performance | Windows power mode slider |
| Choose startup apps to turn off | Same switch as Task Manager → Startup apps, with advice per app ("Safe to turn off", "Your call", "Keep on") |
| Run Roblox on the graphics card | On laptops with two graphics chips: Windows' own per-app choice (Settings → Display → Graphics) for Roblox |

Every change is logged on the **Changes** tab with the previous value, and **Undo** puts it back exactly. After a fix, Kakusei rescans and shows the score change (e.g. "▲ +31 since your first scan (15 → 46)"). All fixes are per-user settings: none of them need admin, none touch the registry outside your own user hive, and there is no "registry cleaning". (Family controls, below, are the one feature that needs an administrator, on purpose.)

**Clean up.** Shows how much each category takes and lets you tick what to remove before anything is deleted:

- Temp files (older than a day), app crash dumps, Windows error reports
- Browser caches for Chrome, Edge, Brave, Vivaldi, Opera, Opera GX and Firefox (only while that browser is closed; logins, history and passwords aren't touched)
- Steam's unfinished downloads and temp files (unticked by default)
- Roblox's old log files and leftover downloads, including Bloxstrap and Fishstrap logs (only while Roblox is closed)
- Recycle Bin (unticked by default)
- Old installers and archives in Downloads: only suggested, you pick files one by one, and they go to the Recycle Bin, not deleted
- Windows Update leftovers: links to Windows' own Storage settings, which can do it safely with admin rights

It never touches shader caches (deleting them causes stutter while they rebuild), Prefetch or the registry. Files in use are skipped. Cleanups are logged on the Changes tab too.

![Clean up screen (sample data)](docs/cleanup.png)

**What's using space.** A read-only folder-size breakdown of any drive or your user folder: drill into folders, see the largest files, and open them in Explorer to decide yourself.

**Network lag check.** Pings your router and the internet for about 5 seconds and says where lag comes from: your Wi-Fi (weak signal, 2.4 GHz, a busy router), your PC, or your internet provider. Shows ping, jitter, packet loss and DNS time with a ping chart, and the Wi-Fi band, standard and signal. Read-only.

![Network lag check (sample data)](docs/network.png)

**iPhone.** Plug an iPhone into the PC, tap **Trust** on the phone, and Kakusei reads its storage, battery health and charge cycles, biggest apps (and how much data each keeps), crash reports from the last 30 days, and optionally how much space photos and videos use. It's read-only: nothing on the phone is changed, deleted or uploaded, and it only works with a phone that's unlocked and has trusted this PC. Turn on **Wi-Fi sync** to scan it over your home Wi-Fi without the cable. Away from home, an Apple Shortcut you build from the steps in the app saves a tiny check-in (battery, charging, Wi-Fi) to your own iCloud Drive, and Kakusei shows it. Needs Apple's free **Apple Devices** app (or iTunes) for the USB driver; Kakusei links to it if it's missing.

![iPhone check-up (sample data)](docs/iphone.png)

**Family controls.** For parents, on the PC a child uses. Protected by an admin password, and every change also needs Windows administrator approval:

- Block websites (type them or pick groups like social media or video), in Chrome, Edge, Brave and Firefox and optionally in every other app through the Windows hosts file
- Turn off private browsing (Incognito, InPrivate, guest windows) and stop history from being deleted
- SafeSearch on Google and Bing, YouTube Restricted Mode (moderate or strict)
- Stop websites from using location, notifications, camera and microphone, or pop-ups; turn off browser extensions
- A history viewer behind the password, with "Block site" next to each visit

It works through the browsers' official policy settings, so it's visible on purpose: browsers say they're "managed by your organization" and Kakusei shows a banner. Turning it off puts every setting back exactly as it was, including an organization's own policies. It warns when the child's Windows account is an administrator (which could undo the rules) and lists browsers it can't manage. For screen time across devices it links to Microsoft Family Safety, and for iPhones it walks you through Screen Time, since Apple doesn't let other apps control an iPhone.

How it stays safe: the password is stored only as an Argon2id hash. The rules file sits in `Program Files\Kakusei Family`, which only administrators can change. Changes run through Windows PowerShell after an administrator approves the prompt, and only touch the four browsers' policy keys and the hosts file. The real lock is the child having a standard Windows account. On a shared administrator account, anyone could undo the rules.

![Family controls history (sample data)](docs/family.png)

**Ask Kakusei.** A built-in assistant powered by Claude, an AI made by Anthropic. Ask in your own words ("Why is my PC lagging in games?", "Has my PC crashed this week?", "Is my PC secure?", "How are my devices doing?") and it runs Kakusei's own checks to answer: a scan, the network check, storage, crashes and errors, installed apps, the security check, your devices and the change history. Every finding has an **Ask about this** link, and the Admin and Devices pages have Ask buttons too.

**Explain something in plain English**: paste code, a script, a command someone sent you or an error message, and it says what it does, step by step, and whether it's safe to run.

It can only read. It can't change settings, delete files or run commands, so the one-click fixes stay on their buttons. **Quick / Balanced / Thorough** sets how hard it thinks, and "How Kakusei worked it out" shows its reasoning.

What it needs and costs: your own Anthropic API key (create one at console.anthropic.com → API keys). You pay Anthropic directly, usually a few cents a question, and each answer shows roughly what it cost. Kakusei checks the key with Anthropic, then saves it encrypted with Windows DPAPI so only your Windows account can read it (setting `ANTHROPIC_API_KEY` works too). Nothing is sent until you ask. When you do, your question and the results of the checks it runs go to Anthropic. If the first model declines to answer, another Claude model can finish it, and the answer says so.

![Ask Kakusei explaining a PowerShell command (sample data)](docs/ask.png)

**Admin.** What an IT person checks first, on one page, all read-only:

- **Security check**: Microsoft Defender (real-time protection, tamper protection, how old its virus definitions are) or your other antivirus, the firewall for each network type, UAC, how long since Windows last updated, the accounts on the PC and which are administrators, and the programs other devices can connect to (open ports, named in plain English, e.g. "Remote Desktop" or "Windows file and printer sharing", and whether any network or only this one can reach them)
- **Crashes & errors**: blue screens, unexpected shutdowns, app crashes and freezes, graphics driver resets and disk errors from the Windows event logs, grouped, counted and explained, for the last day, week or month. Harmless noise Windows logs all the time is labelled as such
- **Installed apps**: everything in Apps & features, searchable and sortable by size or install date
- **PC facts**: Windows version and build, maker and model, BIOS, uptime, when Windows was installed, and whether you're signed in as an administrator

Each part links to the Windows settings page that fixes it.

![Admin security check (sample data)](docs/admin.png)

**My devices.** Keep an eye on all your PCs from any of them: online or not, battery, storage, memory, network, health score, top problem and, if that PC allows it, its location, with alerts like "Battery at 12% and not charging", "Low on disk space" or "Hasn't checked in for 3 days".

- There's no Kakusei account or server. Each PC writes a small check-in file to a folder you already sync between them (OneDrive, iCloud Drive, Dropbox or Google Drive) every 15 minutes to 3 hours, through a scheduled task, so it works while Kakusei is closed.
- Your **device key** (`KKS-XXXX-…`) protects it. Check-ins are encrypted with it (ChaCha20-Poly1305), and only devices with the key can read them or join. Kakusei makes the key on the first PC, and you type it on the others. Files from anyone without the key are ignored, and changing the key locks old devices out.
- **Location, with permission.** Each PC decides for itself whether to share where it is (**Share this PC's location**, off by default, set on that PC). When it does, every device with the key sees its last location with how accurate it is (usually within tens of meters, from nearby Wi-Fi) and an **Open map** button (OpenStreetMap). It uses Windows' own location service, so Windows must allow desktop apps to use location; it may ask the first time, and shows its location icon in the taskbar when it's used. If Windows can't tell right now, the last known spot is shown with its time. If Windows location is turned off, nothing is shared and the old spot is forgotten.
- **Every device shows what the others allow**: a "Shares" row on each device (health and storage, network, location, public IP), so you can see which permissions each one gave. The public IP address (also for finding a lost laptop) is only sent if you turn it on for that PC.
- Tracking is visible on purpose. Each tracked PC says so on its Devices page (including "sharing its location"), the task shows in Task Scheduler as "Kakusei device check-in", and **Stop tracking this PC** removes it. Devices only report: nothing can be done to a device remotely.
- Ask Kakusei can tell you how your devices are doing, but exact locations and public IPs are never sent to it: they stay on the Devices page.
- iPhones show up through the iPhone page's Shortcut check-ins.

![My devices (sample data)](docs/devices.png)

**Roblox: your game.** Link your game on the **Roblox** page (paste its link), add an Open Cloud API key, and run it from your PC:

- **Game**: players online, visits and favorites, and every live server's player count, server FPS, average ping, average player FPS, uptime and version, with servers still on an old version marked. **Tell every server** shows a banner in all live servers, and **Restart outdated servers** moves everyone onto your newest version
- **Players & bans**: find anyone by name or ID; ban (1 hour to forever, with the reason they see, a private note for you, and optionally their alt accounts), unban and kick. Bans are Roblox's own, so they hold in every server, and the list includes bans made in game
- **Player data**: browse your data stores, open any player's save as JSON, edit it and save. It warns if that player is in a live server right now (their server would overwrite your edit) and offers to kick them first; saving fails safely if the game saved in between
- Bans, unbans and data edits are logged on **Changes** and can be undone. Announcements, kicks and restarts can't be, so they ask first
- **Unlink this game** (bottom of the Game tab) makes Kakusei forget the game; nothing changes in the game itself. The **API key** tab shows what the key may do, **Check again** asks Roblox afresh, and **Remove key** deletes it from this PC

Setting up the API key (once): on create.roblox.com open **Creator Dashboard → Open Cloud → API Keys** (switch to the group first for a group game) and **Create API Key**. Under **Access Permissions** add your game to each of: **User Restrictions** (read, write), **Data Stores** (list stores, list/read/update entries), **Memory Store** (sorted map read), **Messaging Service** (publish) and, optionally, **Universe** (write, for restarts). Under **Accepted IP Addresses** add `0.0.0.0/0` or your own IP, then generate the key and paste it into Kakusei. Kakusei checks it with Roblox first, shows what it's allowed to do, saves it encrypted with Windows DPAPI and only ever sends it to apis.roblox.com.

![Roblox game admin (sample data)](docs/roblox.png)

**Roblox: the Kakusei Luau library.** Choose your Rojo project folder (the one with `default.project.json`, picked or pasted as a path) and **Install library**. Kakusei puts its files in a `Kakusei` folder inside your server scripts and player scripts folders, as Rojo maps them, and never touches your own files: it refuses to install over a file it didn't write. Sync with Rojo (`rojo serve` or `rojo build`) and publish to put it live. All files are `--!strict` Luau, and the **Luau library** tab shows each one's code with a Copy button.

- **Admin commands in chat** for the owner (or the admins and group ranks in `Config.luau`): `;kick name`, `;ban name 3 reason` (days), `;ban name perm`, `;unban name`, `;announce text`, `;to name`, `;bring name`, `;respawn name`, `;stats`, `;help`. Admin rights are decided on the server only
- **SafeData** for your own code: player data with session locking (a player can't be loaded by two servers at once, which is how items get duplicated), retries, autosave, saving on leave and shutdown, schema versions with migrations, and a kick instead of an empty profile when Roblox can't load their data
- **RemoteGuard** for your own remotes: checks every argument's type and range on the server (including NaN and infinity) and rate-limits each player
- **Live link to the app**: announcements and kicks from the Kakusei app (MessagingService), and each server's stats for the Game tab (MemoryStore)
- **Smooth mode for lagging players**: when a player's frame rate stays low, it offers to turn off shadows, post effects and particles for them
- `Config.luau` is yours: Kakusei writes it once and never replaces it. **Update library** replaces only Kakusei's own files and backs up any you edited first; **Remove** backs up and deletes them. Installs and updates can be undone from Changes (undoing an update puts the previous version back)

To try saving data in Studio, turn on **Game Settings → Security → Enable Studio Access to API Services**. The library's behaviour is tested in a real Luau VM (`crates/kakusei-core/roblox-lib/tests/spec.luau`) on every push.

**Roblox: lag fixer for players.** The scan checks Roblox on this PC: its frame-rate cap against your monitor, a high graphics quality on built-in graphics, laptops that run Roblox on the weaker graphics chip (one-click fix, undoable), several Roblox windows open at once, and big log folders. The network check also tests whether Roblox answers. The **Roblox on this PC** tab gathers all of it.

Ask Kakusei knows about your game too ("Why is my Roblox game lagging?") and can read the library's code to explain how to use it, or write Luau for you. It never sees your API key, your local folders or the private notes on bans.

**Report files.** Save any scan (PC, iPhone or network) as a small `.kakusei` file in Documents\Kakusei Reports, to keep, compare later or send to someone helping you.

## What the scan checks

| Area | Check |
|---|---|
| Display | Monitor running below its max refresh rate (e.g. 60 Hz on a 144 Hz screen) |
| CPU | Overall load during the scan, and which apps are using it |
| Memory | RAM pressure, the biggest RAM users, too little RAM installed |
| Apps | Known background hogs (browsers, Defender scans, Windows Update, RGB software, Wallpaper Engine…) with app-specific advice |
| Graphics | Missing GPU driver (Basic Display Adapter), outdated NVIDIA/AMD/Intel drivers |
| Power | Power saver plan, "Best power efficiency" mode, laptop on battery |
| Storage | Windows drive nearly full, Windows on an HDD, games on an HDD |
| Gaming | Game Mode off, Xbox Game Bar background recording |
| Roblox | Frame-rate cap below the monitor, high graphics on built-in graphics, running on the weaker graphics chip, several Roblox windows, big log folders |
| Startup | How many apps launch with Windows (respects what you disabled in Task Manager) |
| Windows | Restart pending for updates, long uptime, Memory Integrity trade-off |

Each finding has a severity (**Fix now / Warning / Tip / OK**) and a 0–100 score that only counts real problems. Tips never lower the score.

## Project layout

```
crates/kakusei-core/     Rust scanner (no UI). Fully unit-tested.
  src/collect/           Reads facts from the machine (mod.rs = any OS, windows.rs = registry/display APIs)
  src/analyze.rs         Rules engine: facts -> findings. Pure functions, easy to test.
  src/shortcuts.rs       Whitelisted settings pages / driver sites the UI may open
  src/fixes.rs           One-click fixes; each returns a change record with undo data
  src/changes.rs         Change log (%LOCALAPPDATA%\Kakusei\changes.json) and undo
  src/cleanup.rs         Cleanup categories, measuring and safe deletion
  src/diskmap.rs         "What's using space" folder sizes
  src/network/           Network lag check (pings, route, adapter and Wi-Fi details)
  src/phone/             iPhone: pairing and read-only scan over usbmuxd (device.rs), findings (mod.rs), iCloud check-ins
  src/family/            Family controls: browser policies (policy.rs), admin-approved apply (windows.rs), history viewer
  src/assistant/         Ask Kakusei: Claude API client (streaming, tool use), read-only tools (tools.rs)
  src/admin/             Security check, crashes and errors (event logs), installed apps
  src/devices/           My devices: device key and encryption (key.rs), check-ins, location (location.rs), scheduled task (task.rs)
  src/roblox/            Roblox: Open Cloud client (cloud.rs), game admin (mod.rs), library installer (library.rs), Roblox on this PC (pc.rs)
  roblox-lib/            The Kakusei Luau library (server/, client/) and its tests (tests/spec.luau, run by cargo test)
  src/secret.rs          Secrets saved with Windows DPAPI (API key, device key)
  src/reports.rs         .kakusei report files
  src/platform/          The only code that writes to Windows (registry, power, display, Recycle Bin)
  src/sample.rs          Fake "laggy gaming PC" used for tests and UI preview
  src/bin/kakusei-cli.rs Command-line version
src-tauri/               Desktop app shell (Tauri 2): commands for the UI, self-updater
scripts/release.mjs      Version bump commit for a new release
src/                     React + TypeScript UI
e2e/                     UI tests (Playwright) against the browser preview's sample data
.github/workflows/       build.yml: tests, UI tests and a test installer on every push; release.yml: signed release once a new version passes on main
```

## Getting the app

Download the latest **Kakusei_x.y.z_x64-setup.exe** from the [Releases page](https://github.com/spamdemon/laglens/releases/latest) and run it (no admin needed). After that, Kakusei updates itself: when a new version is out it shows an **Update now** banner, and one click downloads, verifies and installs it.

**Coming from LagLens?** It updates to Kakusei like any other update. The Kakusei installer removes the old LagLens app, its shortcuts and its Apps list entry, and Kakusei moves your change history over on first start, so earlier fixes can still be undone. (The app's internal identifier, `app.laglens.desktop`, and this repository's name were kept on purpose so updates keep working. The upgrade itself is tested on every push by `build.yml`.)

**Rather not install anything?** Download **Kakusei_x.y.z_x64-portable.exe** instead. It's the whole app in one file: keep it on your Desktop, in Downloads or on a USB stick and double-click it in File Explorer to open it. It does everything the installed version does; it just can't update itself, so when a new version is out it shows a **Download** button instead. (It needs Microsoft Edge WebView2, which Windows 10 and 11 already have.)

Windows SmartScreen will warn because the app isn't code-signed yet. Click "More info", then "Run anyway".

Test builds of every push to `main` are also available under **Actions → Build → Kakusei-windows** (needs a GitHub login; they expire after 90 days and don't self-update).

## Publishing an update

Work on a `vX.Y` branch, bump the version there, and merge it into `main` when it's ready:

```bash
node scripts/release.mjs 0.6.0     # bumps the version everywhere and commits
git push
```

Merging is the only step. Once the Build checks pass on `main`, the Release workflow builds, signs and publishes the new version (creating the tag), and about 10 minutes later every installed copy offers the update. A push to `main` that doesn't change the version publishes nothing, and Release leaves a warning on the run if `main` has work that isn't in any release yet. It never publishes the same version twice. To publish by hand instead: **Actions → Release → Run workflow**.

How updates stay safe: each release is signed with a private key stored only as the `TAURI_SIGNING_PRIVATE_KEY` repository secret. The app ships with the matching public key (`plugins.updater.pubkey` in `src-tauri/tauri.conf.json`) and refuses any download whose signature doesn't match. **Keep a backup of the private key.** If it's lost, installed copies can no longer be updated and everyone would have to reinstall manually.

## Building locally on Windows

Prerequisites: [Rust](https://rustup.rs), [Node.js 22+](https://nodejs.org), and the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/) (Visual Studio C++ Build Tools + WebView2, already on Windows 11).

```powershell
npm install
npm run tauri dev       # run the app with hot reload
npm run tauri build     # build the installer -> target\release\bundle\nsis\
cargo test -p kakusei-core
cargo run -p kakusei-core --bin kakusei-cli            # scan this PC
cargo run -p kakusei-core --bin kakusei-cli -- network # network lag check
cargo run -p kakusei-core --bin kakusei-cli -- phone   # iPhone (add "pair" the first time, "--media" to count photos)
cargo run -p kakusei-core --bin kakusei-cli -- admin   # security check, crashes and errors, installed apps
cargo run -p kakusei-core --bin kakusei-cli -- devices # your devices (after setting them up in the app)
cargo run -p kakusei-core --bin kakusei-cli -- roblox  # your linked Roblox game
```

The Family controls test changes the real registry and hosts file and needs an administrator, so it only runs when asked (CI runs it on every push): `cargo test -p kakusei-core -- --ignored family_end_to_end`.

Working on the UI only (any OS): `npm run dev` and open http://localhost:1420. In a browser the app shows sample data instead of scanning, and fixes and cleanups are simulated (see `src/demo.ts`). After changing rules, refresh it with `npm run demo-data`.

UI tests: `npm run test:e2e` builds the preview, starts it on port 4173 and runs the Playwright tests in `e2e/` (the first time, `npx playwright install chromium`).

## Design rules

1. **Diagnose before fixing.** Every recommendation comes with the evidence that triggered it.
2. **Never guess.** If something couldn't be read, the rule stays silent rather than inventing a problem.
3. **Honest advice.** No placebo tweaks. Trade-offs (like Memory Integrity) are explained, not hidden.
4. **Everything reversible.** Every setting Kakusei changes is logged with its previous value and can be undone. Deleting files is the one thing that can't be undone, so it only touches caches and leftovers that apps recreate, always shows the size first, and sends anything you might want back (old downloads) to the Recycle Bin.
5. **Ask first.** Nothing changes without a click on a button that says what it does. Ask Kakusei can read but never change anything.
6. **Light.** The scanner itself should never be a background hog.

## Roadmap

- **v0.1** Read-only scanner, plain-English report, self-updater ✅
- **v0.2** Fix & Clean: one-click fixes with undo, storage cleanup, disk space breakdown, before/after score ✅
- **v0.3** iPhone check-up over USB and Wi-Fi, network lag check, Family controls with an admin password, report files ✅
- **v0.4** Ask Kakusei (AI assistant that explains your PC and code in plain English), Admin page (security check, crashes and errors, installed apps), My devices with a device key and opt-in location sharing ✅
- **v0.5** Roblox: game admin panel (bans, player data, live servers, announcements), the Kakusei Luau library for Rojo projects, Roblox lag fixer ✅
- **v0.6** Game profiles: when a game starts, apply fixes (power mode, pause updates/OneDrive, priority) and revert them when it exits, all logged and undoable
- **v0.7** FPS / frame-time capture (PresentMon), before/after benchmark comparison, temperatures and throttling detection
- **Later** Per-game recommendations, comparing saved reports, community-shared results

## License

MIT
