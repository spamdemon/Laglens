# Kakusei 覚醒

**Awaken your PC's true power.** Find out why your PC lags, in plain English, and fix it.

*Kakusei (覚醒) is Japanese for "awakening": the moment in an anime when the hero unlocks the power they had all along. Most laggy PCs are the same: a 165 Hz monitor running at 60 Hz, a CPU held back by a power setting, a dozen apps starting with Windows. Kakusei finds what's holding yours back. Until v0.2.1 it was called LagLens.*

![Kakusei scan results (sample data)](docs/screenshot.png)

Kakusei scans a Windows PC for the things that actually cause stutter, low FPS and a sluggish desktop, tells you what's wrong and why it matters, and fixes what it safely can with one click. Every fix can be undone. No fake "boost" buttons and no RAM-cleaner snake oil.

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

Every change is logged on the **Changes** tab with the previous value, and **Undo** puts it back exactly. After a fix, Kakusei rescans and shows the score change (e.g. "▲ +31 since your first scan (15 → 46)"). All fixes are per-user settings: none of them need admin, none touch the registry outside your own user hive, and there is no "registry cleaning". (Family controls, below, are the one feature that needs an administrator, on purpose.)

**Clean up.** Shows how much each category takes and lets you tick what to remove before anything is deleted:

- Temp files (older than a day), app crash dumps, Windows error reports
- Browser caches for Chrome, Edge, Brave, Vivaldi, Opera, Opera GX and Firefox (only while that browser is closed; logins, history and passwords aren't touched)
- Steam's unfinished downloads and temp files (unticked by default)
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
  src/reports.rs         .kakusei report files
  src/platform/          The only code that writes to Windows (registry, power, display, Recycle Bin)
  src/sample.rs          Fake "laggy gaming PC" used for tests and UI preview
  src/bin/kakusei-cli.rs Command-line version
src-tauri/               Desktop app shell (Tauri 2): commands for the UI, self-updater
scripts/release.mjs      Version bump commit for a new release
src/                     React + TypeScript UI
.github/workflows/       build.yml: tests + test installer on every push; release.yml: signed release on v* tags
```

## Getting the app

Download the latest **Kakusei_x.y.z_x64-setup.exe** from the [Releases page](https://github.com/spamdemon/laglens/releases/latest) and run it (no admin needed). After that, Kakusei updates itself: when a new version is out it shows an **Update now** banner, and one click downloads, verifies and installs it.

**Coming from LagLens?** It updates to Kakusei like any other update. The Kakusei installer removes the old LagLens app, its shortcuts and its Apps list entry, and Kakusei moves your change history over on first start, so earlier fixes can still be undone. (The app's internal identifier, `app.laglens.desktop`, and this repository's name were kept on purpose so updates keep working. The upgrade itself is tested on every push by `build.yml`.)

**Rather not install anything?** Download **Kakusei_x.y.z_x64-portable.exe** instead. It's the whole app in one file: keep it on your Desktop, in Downloads or on a USB stick and double-click it in File Explorer to open it. It does everything the installed version does; it just can't update itself, so when a new version is out it shows a **Download** button instead. (It needs Microsoft Edge WebView2, which Windows 10 and 11 already have.)

Windows SmartScreen will warn because the app isn't code-signed yet. Click "More info", then "Run anyway".

Test builds of every push to `main` are also available under **Actions → Build → Kakusei-windows** (needs a GitHub login; they expire after 90 days and don't self-update).

## Publishing an update

```bash
node scripts/release.mjs 0.2.0     # bumps the version everywhere and commits
git push
```

Then on GitHub: **Actions → Release → Run workflow**. It builds, signs and publishes v0.2.0 (creating the tag), and about 10 minutes later every installed copy offers the update. It refuses to run if that version was already released, so you can't publish the same version twice by accident.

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
```

The Family controls test changes the real registry and hosts file and needs an administrator, so it only runs when asked (CI runs it on every push): `cargo test -p kakusei-core -- --ignored family_end_to_end`.

Working on the UI only (any OS): `npm run dev` and open http://localhost:1420. In a browser the app shows sample data instead of scanning, and fixes and cleanups are simulated (see `src/demo.ts`). After changing rules, refresh it with `npm run demo-data`.

## Design rules

1. **Diagnose before fixing.** Every recommendation comes with the evidence that triggered it.
2. **Never guess.** If something couldn't be read, the rule stays silent rather than inventing a problem.
3. **Honest advice.** No placebo tweaks. Trade-offs (like Memory Integrity) are explained, not hidden.
4. **Everything reversible.** Every setting Kakusei changes is logged with its previous value and can be undone. Deleting files is the one thing that can't be undone, so it only touches caches and leftovers that apps recreate, always shows the size first, and sends anything you might want back (old downloads) to the Recycle Bin.
5. **Ask first.** Nothing changes without a click on a button that says what it does.
6. **Light.** The scanner itself should never be a background hog.

## Roadmap

- **v0.1** Read-only scanner, plain-English report, self-updater ✅
- **v0.2** Fix & Clean: one-click fixes with undo, storage cleanup, disk space breakdown, before/after score ✅
- **v0.3** iPhone check-up over USB and Wi-Fi, network lag check, Family controls with an admin password, report files ✅
- **v0.4** Game profiles: when a game starts, apply fixes (power mode, pause updates/OneDrive, priority) and revert them when it exits, all logged and undoable
- **v0.5** FPS / frame-time capture (PresentMon), before/after benchmark comparison, temperatures and throttling detection
- **Later** Per-game recommendations, comparing saved reports, community-shared results

## License

MIT
