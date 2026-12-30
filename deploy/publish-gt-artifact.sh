#!/usr/bin/env bash
set -euo pipefail

repo=/var/www/Golden-Touch-1127-CA
commit="${2:?Falta el SHA del artefacto}"
[[ "${1:-}" == --artifact && "$commit" =~ ^[0-9a-f]{40}$ ]]
git -C "$repo" fetch --quiet origin main
test "$commit" = "$(git -C "$repo" rev-parse origin/main)"

publisher="$(mktemp)"
trap 'rm -f -- "$publisher"' EXIT
git -C "$repo" show "$commit:deploy/auto-update.sh" > "$publisher"
bash "$publisher" "$@"
