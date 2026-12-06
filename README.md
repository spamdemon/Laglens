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
src-tauri/               Desktop app shell (Tauri 2), exposes run_scan + open_shortcut
src/                     React + TypeScript UI
.github/workflows/       CI: tests on Windows + Linux, builds the Windows installer
```

## Getting the app (no setup needed)

Push this repo to GitHub. Every push to `main` runs the **Build** workflow. Open the run under the **Actions** tab and download the **LagLens-windows** artifact. It contains:

- `LagLens_0.1.0_x64-setup.exe`: the installer (no admin needed)
- `laglens-cli.exe`: command-line scanner (run it in a terminal; `--json` for full output)

Windows SmartScreen will warn because the app isn't code-signed yet. Click "More info → Run anyway".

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

- **v0.1** Read-only scanner and plain-English report ✅
- **v0.2** Game profiles: when a game starts, apply fixes (power mode, pause updates/OneDrive, priority) and revert them when it exits, all logged and undoable
- **v0.3** FPS / frame-time capture (PresentMon), before/after benchmark comparison, temperatures and throttling detection
- **Later** Network/ping diagnostics, per-game recommendations, community-shared results

## License

MIT
