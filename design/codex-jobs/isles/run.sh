#!/usr/bin/env bash
# isles: Codex paintings of the four Act 5 portal isles and their villages (owner ruling 22 Dec 2026). Sequential: ONE codex exec
# at a time, explicit -m, brief on stdin (codex exec -i is variadic, so images go after -i and the
# brief can never be swallowed as an image). Every path is relative to this folder.
#
#   ./run.sh                     every job, in order
#   ./run.sh sample              the SAMPLE: isle-frostfallPeaks + village-frostfallVillage
#   ./run.sh isle-twilightRealm  one job (any brief name without .md)
#   ./run.sh detail-frostfallPeaks   the four detail quarters of one isle (DETAIL.md; never part of a plain ./run.sh)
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

A=anchors; G=guides
# name                         images, in the order the brief names them
JOBS=(
  "isle-frostfallPeaks          $G/frostfallPeaks-guide.png $A/style-overworld-act2.jpg $A/style-town-frostwatch.jpg $A/dungeon-frostfallCavern.jpg"
  "village-frostfallVillage     $A/style-town-frostwatch.jpg $G/frostfallVillage-guide.png $A/dungeon-frostfallCavern.jpg $A/style-overworld-act2.jpg"
  "isle-stormreachIsles         $G/stormreachIsles-guide.png $A/style-overworld-act1.jpg $A/style-town-ironkeep.jpg $A/dungeon-stormreachSpire.jpg"
  "village-stormreachVillage    $A/style-town-ironkeep.jpg $G/stormreachVillage-guide.png $A/dungeon-stormreachSpire.jpg $A/style-overworld-act1.jpg"
  "isle-sunkenTempleIsle        $G/sunkenTempleIsle-guide.png $A/style-overworld-act1.jpg $A/style-town-oasisHaven.jpg $A/dungeon-sunkenTempleDungeon.jpg"
  "village-sunkenTempleVillage  $A/style-town-oasisHaven.jpg $G/sunkenTempleVillage-guide.png $A/dungeon-sunkenTempleDungeon.jpg $A/style-overworld-act1.jpg"
  "isle-twilightRealm           $G/twilightRealm-guide.png $A/style-overworld-act5.jpg $A/style-town-hauntedVillage.jpg $A/dungeon-twilightDungeon.jpg"
  "village-twilightVillage      $A/style-town-hauntedVillage.jpg $G/twilightVillage-guide.png $A/dungeon-twilightDungeon.jpg $A/style-overworld-act5.jpg"
)

# DETAIL PASS (DETAIL.md): the four quarter jobs of an isle, written by tools/make_detail_jobs.py into detail/<isle>/jobs.txt
for f in detail/*/jobs.txt; do [ -f "$f" ] && while IFS= read -r line; do [ -n "$line" ] && JOBS+=("$line"); done < "$f"; done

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
