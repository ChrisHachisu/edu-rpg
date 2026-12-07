#!/usr/bin/env bash
# review2: Codex image generation for the owner's 7 Dec dungeon comments. Sequential: ONE codex exec
# at a time, explicit -m, brief on stdin (codex exec -i is variadic, so images go after -i and the
# brief can never be swallowed as an image). Every path is relative to this folder.
#
#   ./run.sh                     every job, in order
#   ./run.sh shadow-enemy        one job (any brief name without .md)
#   TRIES=2 ./run.sh             tries per job (default 3; a try whose output exists is skipped)
#   MODEL=... ./run.sh           override the model (default gpt-5.6-sol)
#
# Outputs: out/<job>/<job>-try<N>.png.  Log: out/run.log (time, job, try, exit code, seconds, files).
# Each call runs inside its own out/<job>/work-try<N>/ so stray files stay contained.
# Stops at once if codex reports a usage limit. Generates nothing else, commits nothing.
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
  "mat-stormNest          $A/style-act1-materials-sunkenCellar.jpg $A/current-stormNest-f1.jpg"
  "mat-desertTomb         $A/style-act1-materials-sunkenCellar.jpg $A/current-desertTomb-f1.jpg"
  "tomb-tablet            $A/style-act1-props-sheet.png $A/current-tomb-tablet.png"
  "bandit-wire-spikes     $A/style-act1-props-sheet.png $A/current-bandit-wire-spikes.png"
  "shadow-enemy           $A/style-monster-shadow.png $A/style-monster-shadowWisp.png $A/style-monster-wraith.png $A/current-shadow-enemy.png"
  "oasis-sluice           $A/style-act1-props-sheet.png $A/current-sluice-wheel.png $A/current-oasisDepths-f1.jpg"
  "mine-props             $A/style-act1-props-sheet.png $A/current-mine-kit.png"
  "mine-track             $A/style-act1-props-sheet.png $A/current-mine-kit.png"
  "mat-crystalCave        $A/style-act1-materials-mistyGrotto.jpg $A/target-crystal-floor-codex.jpg $A/style-misty-f1.jpg $A/current-crystal-ingame.png"
  "crystal-pillars        $A/style-act1-props-sheet.png $A/target-crystal-floor-codex.jpg $A/current-crystal-kit.png $A/current-crystal-ingame.png"
  "mat-crystalCave-v2     $A/style-act1-materials-mistyGrotto.jpg $A/target-crystal-floor-codex.jpg $A/style-misty-f1.jpg $A/current-crystal-ingame.png"
  "crystal-plaque-barrier $A/style-act1-props-sheet.png $A/target-crystal-floor-codex.jpg $A/current-crystal-kit.png $A/current-crystal-ingame.png"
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
  if [ -z "$want" ] || [ "$want" = "$1" ]; then run_one "$@"; fi
done
