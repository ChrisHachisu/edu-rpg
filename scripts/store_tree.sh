#!/bin/sh
# Turn THIS checkout into the App Store release tree: testers flag off, jump-points.json gone, pins and gate manifest rewritten,
# then the store release build must say RELEASE PAYLOAD OK. Run it on a release branch or worktree, never on the shared branch.
#   sh scripts/store_tree.sh        (dist/ is untouched; add the Mac steps with build-release.sh --store --ios)
set -e
cd "$(dirname "$0")/.."
[ "$(git rev-parse --abbrev-ref HEAD)" != ship-wip ] || { echo "not on ship-wip: use a release branch" >&2; exit 2; }
sed -i.bak 's|^window.__QOK_TESTERS__ = true;.*|window.__QOK_TESTERS__ = false;   // public App Store release|' public/ui-overhaul.js && rm -f public/ui-overhaul.js.bak
rm -f public/acts-hifi/jump-points.json
python3 scripts/acts/restamp_cloud_pins.py
python3 scripts/acts/write_gate_manifest.py && python3 scripts/acts/write_gate_manifest.py --check
sh scripts/build-release.sh --store --no-swap
