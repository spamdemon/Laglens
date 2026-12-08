#!/usr/bin/env bash
# After Claude edits a file, run the fast check for its language and hand any
# errors back (exit 2 + stderr) so they're fixed in the same turn.
#   .ts/.tsx          -> tsc --noEmit on the UI
#   crates/**/*.rs    -> cargo check on kakusei-core
#   src-tauri/**/*.rs -> cargo check on the Tauri crate
# Anything else is ignored. Full tests stay in CLAUDE.md's "Checks".
set -uo pipefail

file=$(jq -r '.tool_input.file_path // .tool_response.filePath // empty')
[ -n "$file" ] || exit 0
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
cd "$root" || exit 0

case "$file" in
  *.ts|*.tsx)
    out=$(npx --no-install tsc -p . --noEmit --pretty false 2>&1) && exit 0
    what="TypeScript" ;;
  */src-tauri/*.rs)
    out=$(cargo check -q -p kakusei --message-format short 2>&1) && exit 0
    what="cargo check -p kakusei" ;;
  *.rs)
    out=$(cargo check -q -p kakusei-core --all-targets --message-format short 2>&1) && exit 0
    what="cargo check -p kakusei-core" ;;
  *) exit 0 ;;
esac

lines=$(echo "$out" | grep -E 'error|warning' | head -30)
[ -n "$lines" ] || lines=$(echo "$out" | tail -30)
printf '%s found errors after editing %s:\n%s\n' "$what" "${file#"$root"/}" "$lines" >&2
exit 2
