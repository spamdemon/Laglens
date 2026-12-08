---
name: release
description: Prepare a Kakusei release on its vX.Y branch. Runs every check, updates the README and demo data, bumps the version, pushes the branch, runs CI on Windows and Linux and waits for the result. Use when the user asks to release, ship, bump the version, or prepare vX.Y.Z.
---

# Release Kakusei

The argument is the version, like `0.6.0`. If it's missing, read `[workspace.package] version` in Cargo.toml, propose the next minor version, and ask.

Merging into `main` and running the Release workflow publish to every installed copy, so they are the owner's call: stop and ask before either.

## 1. Branch

Work on `vX.Y` (for 0.6.0 that's `v0.6`). If you're on `main`, create the branch from it. Don't release from `main` directly.

## 2. Checks (stop on the first failure, fix it, and run them all again)

```bash
cargo test -p kakusei-core
cargo clippy -p kakusei-core --all-targets -- -D warnings
cargo clippy -p kakusei-core --lib --bins --target x86_64-pc-windows-gnu -- -D warnings
cargo check -p kakusei
npx tsc -b
npx vite build
npm run test:e2e
```

Never disable a test, skip a check or loosen a lint to get past a failure.

## 3. README

For every feature since the last release, check the README says what it does, what it changes and how to undo it, and that its screenshot in `docs/` is current. Move the release's line in **Roadmap** to done (✅) and make sure the next milestone is listed.

## 4. Version

On a clean tree, `node scripts/release.mjs X.Y.Z` sets the version in Cargo.toml, Cargo.lock, package.json and package-lock.json and commits. If the tree isn't clean, make the same edits by hand:

- `[workspace.package] version` in Cargo.toml
- `npm version X.Y.Z --no-git-tag-version --allow-same-version`
- `cargo update --workspace`

Then run `npm run demo-data` so the preview's sample data shows the new version, and `npx vite build`.

Check: `grep -rn '"OLD_VERSION"' --include=*.json --include=*.toml . | grep -v node_modules | grep -v target` finds nothing.

## 5. Commit and push

Commit with a message that lists what's in the release. Push with `git push -u origin vX.Y`, retrying network errors up to 4 times with backoff.

## 6. CI

CI only runs by itself on `main`, so start it on the branch and wait:

```bash
gh workflow run build.yml --ref vX.Y
gh run list --branch vX.Y --limit 1          # get the run id
gh run watch <id> --exit-status
```

If a job fails, `gh run view <id> --log-failed` shows the failing step. Find the cause, fix it, push, and run CI again (at most 5 rounds before asking the user).

## 7. Report

Tell the user:
- what's in the release
- each CI job's result (Windows, Linux)
- that it's ready to merge into `main` when they say so, and that publishing is **Actions → Release → Run workflow** on `main` once merged
