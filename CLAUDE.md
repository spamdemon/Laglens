# Kakusei: notes for Claude

Windows PC optimizer. Tauri 2 shell (`src-tauri/`), Rust core with all the logic and tests (`crates/kakusei-core/`), React 19 + TypeScript UI (`src/`). The README's "Project layout" says where things live.

## Checks

- `cargo test -p kakusei-core` (includes the Luau library's tests in a real Luau VM)
- `cargo clippy -p kakusei-core --all-targets -- -D warnings`, and for Windows-only code also `--target x86_64-pc-windows-gnu --lib --bins`
- `cargo check -p kakusei` (the Tauri crate)
- `npx tsc -b`, then `npx vite build`
- `npm run test:e2e` (Playwright against the browser preview; see "UI verification")

A project hook (`.claude/hooks/after-edit-check.sh`) runs `tsc` after each edit to a `.ts`/`.tsx` file and `cargo check` after each edit to a `.rs` file, and hands back any errors. It's a quick check, not a substitute for the list above.

The built-in core: `scripts/build-mgba-core.sh` builds `src-tauri/cores/mgba_libretro.dll` (needs `cmake` and the mingw-w64 `-win32` gcc/g++), and the app embeds it when it's there (`cfg(builtin_core)` in `src-tauri/build.rs`); without it the app builds and says the emulator isn't in this copy. CI builds it in the `core` job. `scripts/build-mgba-core.sh --linux` makes a Linux build for the real-core test: `KAKUSEI_TEST_MGBA_CORE=$PWD/target/mgba-core/linux/mgba_libretro.so cargo test -p kakusei-core -- --ignored mgba`.

Windows CI checks files out with CRLF line endings unless `.gitattributes` says otherwise. Anything embedded with `include_str!` or compared byte for byte (the Luau library) is pinned to LF there.

## Release checklist

1. Work on a `vX.Y` branch, never straight on `main`.
2. All the checks above pass.
3. README documents every new feature (what it does, what it changes, how to undo it), and its Roadmap is updated. A feature that works with another company's product or service adds that company's names to the trademarks table in `LEGAL.md` (and the Legal window in `src/components/LegalDialog.tsx` when it's a new company).
4. Version bumped everywhere: `node scripts/release.mjs X.Y.Z` on a clean tree (Cargo.toml, Cargo.lock, package.json, package-lock.json, and it regenerates `THIRD-PARTY-NOTICES.md`), or by hand when the tree isn't clean (then `npm run notices` too). Then `npm run demo-data` so the demo JSON carries the new version.
5. Push the branch, run CI on it (`gh workflow run build.yml --ref vX.Y`), and wait for both the Windows and Linux jobs. Report each job's result. Fix failures; never disable a test or loosen a lint to get green.
6. Merging into `main` is the owner's call, and it publishes: once Build passes on `main`, the Release workflow releases any version that isn't released yet. So ask before merging, as soon as the branch is green, as its own short question (AskUserQuestion), never only at the end of a long report. Once merged, watch the Release run (`gh run list --workflow release.yml --limit 1`) and give the owner the release link, or fix what failed.
7. Don't let finished work wait. Whenever you report on a release, end with what's still waiting on the owner: version branches not in `main` (`git log --oneline origin/main..origin/vX.Y`) and the latest release (`gh release list --limit 1`).

## UI verification

- After wiring any UI, open it in the browser preview (`npx vite build && npx vite preview --port 4173`, sample data from `src/demo.ts`) and look at screenshots of each state: empty, loaded, after each action, errors. Check names, IDs, counts and relative times ("saved 30 seconds ago") against the action just taken.
- Lock in every UI bug found this way with a Playwright test in `e2e/`.

## Demo data

- `src/demo.ts` simulates every desktop command for the browser preview. Keep it consistent: an action on player X shows X's name and ID everywhere (toasts, lists, the change log), and undo in Changes reverses the demo state.
- After changing Rust rules or samples, regenerate with `npm run demo-data`.

## Integrations

A new integration (like Roblox) is done only when it has:
- Rust core with tests (`crates/kakusei-core/src/<name>/`), Tauri commands in `src-tauri/src/lib.rs`, wrappers in `src/api.ts`, types in `src/types.ts`, a demo in `src/demo.ts`
- its UI page and styles, wired into the sidebar in `src/App.tsx`
- matching read-only Ask Kakusei tools in `crates/kakusei-core/src/assistant/tools.rs`, keeping private data out (local paths, keys, exact locations, private notes), and a paragraph in the assistant's system prompt
- a README section and a sample-data screenshot in `docs/`

## Rules that don't change

- Every change Kakusei makes is logged in `changes.rs` with undo data; anything that can't be undone asks first.
- Ask Kakusei can only read. It never gets a tool that changes anything.
- Admin mode (built-in emulator, cheats, mods, creatures, save editor) unlocks only with the owner's admin password: one password, chosen by the owner, built in at release from the `KAKUSEI_OWNER_HASH` secret (`owner.rs`). Never add a way to set, reset or bypass it on a PC, and never make installing Kakusei an admin. Family controls keep their own per-PC family password and the Journal its own; the owner's password opens neither.
- Device tracking stays visible on each tracked device, with no way to send commands to a device.
- Secrets (API keys, device key) are stored with Windows DPAPI via `secret.rs` and are never logged or sent to Claude.
- Don't put model names or IDs in commits, PRs, code comments or docs.
- Kakusei ships and downloads no games, BIOS files, patches or other companies' artwork, downloads no emulator cores, and doesn't link to places to get them. The one exception is the built-in mGBA core: open source (MPL-2.0), built unchanged from mGBA's official source at the release pinned in `scripts/build-mgba-core.sh`, embedded in Kakusei.exe, and off until an admin turns it on. Its license texts live in `src-tauri/cores/licenses/` and go into `THIRD-PARTY-NOTICES.md`; a core the user adds is used before it. Legal notices live in `LEGAL.md`, `THIRD-PARTY-NOTICES.md` (generated) and the in-app Legal window; the installer shows `src-tauri/windows/installer-license.txt` and installs the notices in its `legal` folder.
