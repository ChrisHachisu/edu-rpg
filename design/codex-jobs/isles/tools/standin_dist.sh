#!/bin/sh
# TEST ONLY. Put stand-in isle and village art into a CLOUD dist (never into public/), so the isle runtime and
# scripts/auto/checks/isles.cjs can be run before the paintings exist.
#   sh design/codex-jobs/isles/tools/standin_dist.sh /home/user/work/<track>/dist [isle-picture.png] [village-picture.png]
# Default pictures: the layout guides of Frostfall (flat colours; the walk mask is traced from them like from a painting).
set -eu
cd "$(dirname "$0")/../../../.."
DIST=${1:?usage: standin_dist.sh <cloud dist> [isle picture] [village picture]}
[ -f "$DIST/acts-hifi/manifest.json" ] || { echo "not a built dist: $DIST" >&2; exit 2; }
case "$DIST" in "$(pwd -P)/dist"|"$(pwd -P)/public"*) echo "refusing the repository's own dist/ or public/" >&2; exit 2 ;; esac
ISLE=${2:-design/codex-jobs/isles/guides/frostfallPeaks-guide.png}
VIL=${3:-design/codex-jobs/isles/guides/frostfallVillage-guide.png}
TMP=$(mktemp -d)
python3 scripts/acts/install_isles.py isle frostfallPeaks "$ISLE" --out "$TMP"
python3 scripts/acts/install_isles.py village frostfallVillage "$VIL" --out "$TMP"
mkdir -p "$DIST/acts-hifi/isles" "$DIST/act1-hifi/town"
cp "$TMP"/acts-hifi/isles/* "$DIST/acts-hifi/isles/"
cp "$TMP"/act1-hifi/town/* "$DIST/act1-hifi/town/"
python3 - "$DIST/acts-hifi/manifest.json" <<'PY'
import json, sys
p = sys.argv[1]; M = json.load(open(p))
if 'frostfallVillage' not in M['towns']: M['towns'] = sorted(M['towns'] + ['frostfallVillage'])
json.dump(M, open(p, 'w'))
PY
rm -rf "$TMP"
echo "STAND-IN installed in $DIST (frostfallPeaks, frostfallVillage). Rebuild the dist to remove it."
