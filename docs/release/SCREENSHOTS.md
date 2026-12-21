# Store screenshots: sizes, shot list, how to capture

Written 2026-12-22. Apple spec read 2026-12-20/22 from the App Store Connect screenshot-specifications page.

## Does the app run on iPad?

Yes. `ios/App/App.xcodeproj/project.pbxproj` has `TARGETED_DEVICE_FAMILY = "1,2"` (Debug and Release) and
`Info.plist` lists all four iPad orientations (iPhone is portrait only). So **iPad 13" screenshots are
required** unless the device family is changed to `1` (iPhone only; the app would then run on iPad in
iPhone-compatibility mode and no iPad screenshots are needed). iPad verification was owner-deferred in
September and the build-100 iPad check never ran: **Chris decides (BLOCKERS B-8)**. Changing to `1` is a
one-line native change on the Mac, re-signed and re-verified like any build.

## Required sizes (1-10 screenshots per size, PNG or JPEG, **no alpha/transparency**)

| Apple class (marketing size) | Pixels, portrait | Required? | Device to match |
|---|---|---|---|
| iPhone, Dynamic Island, large (6.9") | 1320x2868 (also 1290x2796, 1260x2736) | optional on the page, but it is the one that represents us best; provide it | iPhone 16/17 Pro Max |
| iPhone, Face ID, large (6.5") | 1284x2778 or 1242x2688 | **required only if no 6.9" set is given** | iPhone 11 Pro Max / XS Max |
| iPhone, Dynamic Island, medium (6.1"/6.3") | 1206x2622 or 1179x2556 | **listed as required** on the current page | iPhone 16 (the canonical sim, 1179x2556) |
| iPad 13" | 2064x2752 or 2048x2732 | **required if the app runs on iPad** | iPad Pro 13" (M4) / 12.9" |

All smaller classes are scaled by Apple from these. iPhone is portrait only, so portrait sizes only.
iPad: portrait recommended (the game's layout is designed portrait; landscape iPad is unverified).

**Plan: 3 sets x 2 languages**: 6.9" 1320x2868, 6.3" 1206x2622 (or 1179x2556 from the iPhone 16 sim),
iPad 13" 2064x2752; English and Japanese localisations each get their own set (Japanese UI, Japanese
captions). 5-8 shots each. If time is short: 1 shot per size per language is the legal minimum; the
first 3 matter most (they show in search results).

## Shot list (same order for every size and language)

Use the **store build** (testers flag false, so no "Testers" row in Settings). No debug overlay.
Captions (optional, METADATA.md) go in a band above or below the game image, not over UI.

| # | Scene | How to reach (cloud) | Must show | Must not show |
|---|---|---|---|---|
| 1 | Title screen with hero | load, `toTitle()` | title logo, hero | the version string if any debug text |
| 2 | Battle, question open | seeded Act 1 save on grass, force an encounter; screenshot when the question panel is up | monster, question, 4 answers or keypad | a wrong-answer damage flash |
| 3 | New Game grade choice | title > New Game > name > grade screen | grade buttons K-6 | |
| 4 | Greenhollow, villager dialogue | seeded save in Greenhollow beside an NPC, open the talk | town art, speech box | |
| 5 | Overworld | seeded save on the Act 2 coast near Port Sapphire (painted coast, water) | world map, hero | green seams or missing mountain patches (INSTALL/A1FIX must be done first) |
| 6 | Dungeon with its mechanic | seeded save in Crystal Cave (light) or Coastal Reef (tide), automap visible | mechanic, map | |
| 7 | Boss fight | seeded save at an Act 1-2 boss (Toad/Serpent), battle open | big boss sprite, question | the Demon King if Chris finds it too dark |
| 8 | Settings | in-game menu > Settings | grade, language, furigana, timer | **no "Testers: Jump to..." row** |

For Japanese: seed `player.locale = 'ja'` with kanji + furigana on (the shipped default) so the shots show
what a Japanese player sees. Do not show prices, ratings, other apps, or "for kids" (Guidelines 2.3.7/2.3.8).

## Option A (preferred for fidelity): iOS Simulator on tr (Mac)

Real WKWebView, real safe areas, exact pixel sizes, no conversion:
```sh
xcrun simctl boot "iPhone 16 Pro Max"     # 1320x2868
xcrun simctl status_bar booted override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4
# install the store-build Release .app (RELEASE-IDENTITY / run-ios.sh), play to each scene, then:
xcrun simctl io booted screenshot --type=png shot1-en-69.png
```
iPhone 16 (canonical UDID 1D7EAC42-...) gives 1179x2556 (medium class). iPad Pro 13" (M4) sim gives
2064x2752. tr has 8 GB: one simulator at a time. Simulator PNGs have no alpha.

## Option B (cloud): Playwright harness at the exact resolution

The probe harness (`scripts/acts/probe/lib.cjs`) launches a 390x844 viewport; a store-shot script needs its
own context per size. CSS viewport x deviceScaleFactor = output pixels:

| Target | viewport (CSS px) | deviceScaleFactor | Output |
|---|---|---|---|
| 6.9" | 440 x 956 | 3 | 1320x2868 |
| 6.3" | 402 x 874 | 3 | 1206x2622 |
| 6.5" (only if needed) | 428 x 926 | 3 | 1284x2778 |
| iPad 13" | 1032 x 1376 | 2 | 2064x2752 |

Sketch (`scripts/acts/probe/store_shots.cjs`, not written yet; one Chromium; store dist served on a free port):

```js
const { chromium, bootSave, toTitle, save } = require('./lib.cjs');   // reuse bootSave/toTitle
const SIZES = { '69': [440, 956, 3, true], '63': [402, 874, 3, true], 'ipad13': [1032, 1376, 2, false] };
for (const [tag, [w, h, dpr, phone]] of Object.entries(SIZES)) {
  const browser = await chromium.launch({ headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'] });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: true, isMobile: phone });
  await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true }; });
  const page = await ctx.newPage();
  // per scene: await bootSave(page, save({...scene seed...})); wait for art to settle; then
  await page.screenshot({ path: `out/${tag}-en-2-battle.png`, type: 'png' });
  await browser.close();
}
```
Then strip alpha and check size (Pillow 13 is installed):
```sh
python3 -I -c "import sys,PIL.Image as I; [I.open(p).convert('RGB').save(p) for p in sys.argv[1:]]" out/*.png
python3 -I -c "import sys,PIL.Image as I; [print(p, I.open(p).size, I.open(p).mode) for p in sys.argv[1:]]" out/*.png
```
Caveats of option B: headless Chromium with SwiftShader, not WKWebView (fonts and WebGL can differ
slightly); no iOS status bar or safe-area insets (`env(safe-area-inset-*)` = 0), so HUD placement differs a
little from a device; iPad layout at 1032x1376 is unverified. A tester-flag dist must not be used for shot 8.
Option B is fine for drafts and for Chris to choose shots; Option A for the final upload if tr is free.

## Upload

App Store Connect > app > iOS App 1.0 > (language) > Previews and Screenshots > drag per size. Upload the
largest iPhone size first; switch the language menu (top right) to Japanese for the JA set. App previews
(video) are optional; skip for 1.0.

## Source
- [Screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)
