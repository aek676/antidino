#!/usr/bin/env bash
set -euo pipefail

server="${1:-}"
if [[ ! "$server" =~ ^https://[^/#[:space:]]+$ ]]; then
	echo "usage: bun run shortcut https://<server host>" >&2
	exit 1
fi

root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/dist/Cita de Elvis.shortcut"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

sed "s#__SERVER__#${server}#" "$root/siri/cita-de-elvis.cherri" >"$work/shortcut.cherri"
mkdir -p "$root/dist"
cd "$root" && cherri "$work/shortcut.cherri" --hubsign --share=anyone --no-ansi "--output=$out"

echo "$out"
