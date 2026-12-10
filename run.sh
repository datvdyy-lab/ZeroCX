#!/usr/bin/env bash
# Launch ZeroCX. Godot 4 must be on PATH as `godot` or `godot4`.
cd "$(dirname "$0")"
set -euo pipefail
if command -v godot >/dev/null 2>&1; then
  GODOT=(godot)
elif command -v godot4 >/dev/null 2>&1; then
  GODOT=(godot4)
else
  echo "Godot 4 is required. Install it and ensure 'godot' or 'godot4' is on PATH." >&2
  exit 1
fi
exec "${GODOT[@]}" --path "$PWD" --rendering-driver opengl3 "$@"
