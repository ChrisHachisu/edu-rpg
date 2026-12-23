#!/usr/bin/env bash
# title1: three moods for the painted title screen (owner's pick of 23 Dec 2026; mockups, nothing is installed until one is chosen).
# Same runner as ../isles/run.sh: one codex exec at a time, brief on stdin, stops at a usage limit.
#   TRIES=2 ./run.sh            every job      ./run.sh title-dusk   one job
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"
MODEL="${MODEL:-gpt-5.6-sol}"
TRIES="${TRIES:-3}"
LOG="out/run.log"
mkdir -p out
command -v codex >/dev/null || { echo "codex not on PATH" >&2; exit 1; }
# macOS has no `timeout` unless coreutils is installed (then it is `gtimeout`); run without one otherwise.
TO=(); if command -v timeout >/dev/null; then TO=(timeout 900); elif command -v gtimeout >/dev/null; then TO=(gtimeout 900); fi

A=anchors
JOBS=(
  "title-morning  $A/hero-sheet.png $A/grass_plains.jpg $A/style-overworld-act1.jpg"
  "title-dusk     $A/hero-sheet.png $A/grass_plains.jpg $A/style-overworld-act1.jpg $A/demon_castle.jpg"
  "title-stars    $A/hero-sheet.png $A/grass_plains.jpg $A/style-overworld-act1.jpg"
)

run_one() {   # name images...
  local name="$1"; shift
  local brief="briefs/$name.md"
  [ -f "$brief" ] || { echo "missing $brief" >&2; return 1; }
  local imgs=(); for i in "$@"; do [ -f "$HERE/$i" ] || { echo "missing $i" >&2; return 1; }; imgs+=("$HERE/$i"); done
  mkdir -p "out/$name"
  for t in $(seq 1 "$TRIES"); do
    local work="$HERE/out/$name/work-try$t"; mkdir -p "$work"
    local target="$HERE/out/$name/$name-try$t.png"
    [ -f "$target" ] && { echo "skip $target (exists)"; continue; }
    sed -e "s#@@OUT@@#$target#g" "$brief" > "$work/brief.md"
    local t0=$(date +%s)
    echo "$(date -u +%FT%TZ) START $name try$t" | tee -a "$LOG"
    ( cd "$work" && ${TO[@]+"${TO[@]}"} codex exec -m "$MODEL" --skip-git-repo-check -i "${imgs[@]}" < "$work/brief.md" ) \
        > "$work/codex.out" 2>&1
    local rc=$?
    local files=$([ -f "$target" ] && echo 1 || echo 0)
    echo "$(date -u +%FT%TZ) END   $name try$t rc=$rc secs=$(( $(date +%s) - t0 )) files=$files" | tee -a "$LOG"
    if grep -qi "usage limit" "$work/codex.out"; then
      echo "codex usage limit hit -- stopping. See $work/codex.out" | tee -a "$LOG"; exit 2
    fi
  done
}

want="${1:-}"
for j in "${JOBS[@]}"; do
  # shellcheck disable=SC2086
  set -- $j
  case "$1" in detail-*) if [ "$want" = "$1" ] || [ "${1%-q[0-3]}" = "$want" ]; then run_one "$@"; fi; continue;; esac   # detail jobs run only when asked for by name
  if [ -z "$want" ] || [ "$want" = "$1" ] || { [ "$want" = sample ] && case "$1" in *[Ff]rostfall*) true;; *) false;; esac; }; then run_one "$@"; fi
done
