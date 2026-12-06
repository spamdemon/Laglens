# LagLens

**Find out why your PC lags, in plain English.**

![LagLens scan results (sample data)](docs/screenshot.png)

LagLens scans a Windows PC for the things that actually cause stutter, low FPS and a sluggish desktop, and tells you what's wrong, why it matters and exactly how to fix it. No fake "boost" buttons and no RAM-cleaner snake oil.

> **v0.1 is read-only.** It never changes anything on your PC. It only reads settings and usage, then links you to the right Windows settings page.

## What v0.1 checks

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
crates/laglens-core/     Rust scanner (no UI). Fully unit-tested.
  src/collect/           Reads facts from the machine (mod.rs = any OS, windows.rs = registry/display APIs)
  src/analyze.rs         Rules engine: facts -> findings. Pure functions, easy to test.
  src/shortcuts.rs       Whitelisted settings pages / driver sites the UI may open
  src/sample.rs          Fake "laggy gaming PC" used for tests and UI preview
  src/bin/laglens-cli.rs Command-line version
src-tauri/               Desktop app shell (Tauri 2): run_scan + open_shortcut commands, self-updater
scripts/release.mjs      Version bump + tag for a new release
src/                     React + TypeScript UI
.github/workflows/       build.yml: tests + test installer on every push; release.yml: signed release on v* tags
```

## Getting the app

Download the latest **LagLens_x.y.z_x64-setup.exe** from the [Releases page](https://github.com/spamdemon/laglens/releases/latest) and run it (no admin needed). After that, LagLens updates itself: when a new version is out it shows an **Update now** banner, and one click downloads, verifies and installs it.

Windows SmartScreen will warn because the app isn't code-signed yet. Click "More info", then "Run anyway".

Test builds of every push to `main` are also available under **Actions → Build → LagLens-windows** (needs a GitHub login; they expire after 90 days and don't self-update).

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
cargo test -p laglens-core
cargo run -p laglens-core --bin laglens-cli
```

Working on the UI only (any OS): `npm run dev` and open http://localhost:1420. In a browser the app shows sample data instead of scanning. After changing rules, refresh it with `npm run demo-data`.

## Design rules

1. **Diagnose before fixing.** Every recommendation comes with the evidence that triggered it.
2. **Never guess.** If something couldn't be read, the rule stays silent rather than inventing a problem.
3. **Honest advice.** No placebo tweaks. Trade-offs (like Memory Integrity) are explained, not hidden.
4. **Everything reversible** (from v0.2). Every change LagLens makes will be logged and can be undone.
5. **Light.** The scanner itself should never be a background hog.

## Roadmap

- **v0.1** Read-only scanner, plain-English report, self-updater ✅
- **v0.2** Game profiles: when a game starts, apply fixes (power mode, pause updates/OneDrive, priority) and revert them when it exits, all logged and undoable
- **v0.3** FPS / frame-time capture (PresentMon), before/after benchmark comparison, temperatures and throttling detection
- **Later** Network/ping diagnostics, per-game recommendations, community-shared results

## License

MIT
