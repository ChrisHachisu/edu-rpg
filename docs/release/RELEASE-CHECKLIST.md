# Release checklist: TestFlight build to public App Store (Quest of Knowledge 1.0)

Written 2026-12-22 JST by the STORE worker (docs only; nothing was run on the Mac or in App Store Connect).
Repo facts are from branch `ship-store` (= `ship-wip` b29af38). Apple facts were read on 2026-12-21/22 from
developer.apple.com (sources at the end). **GUESS** marks anything not confirmed.

App facts: bundle id `app.chalkmap.questofknowledge`, ASC app id 6785524760, team M969PWP3PU,
version `1.0` (Fastfile `APP_VERSION`), build number = TestFlight latest + 1 (Fastfile, floor 5; last
known upload was build 100 on 2 Dec; the plan's next build is 101). Device family `1,2` (iPhone + iPad),
deployment target iOS 16.4, iPhone portrait only, iPad all four orientations.

---

## 0. What a store build is (and how it differs from the TestFlight builds so far)

All builds since 85 used the `beta_unsealed` lane with the **testers flag on**. A store build is the
same lane, but the payload must first pass `scripts/build-release.sh --store`, which fails unless:

| Must be off/absent in the store payload | Where | Checked by |
|---|---|---|
| `window.__QOK_TESTERS__ = false` (Testers: Jump to... row in Settings, jump fetch) | `public/ui-overhaul.js:44` (now `true`) | build-release.sh `--store` (greps `__QOK_TESTERS__ = [a-z]*`) |
| No `jump-points.json` anywhere in the payload | `public/acts-hifi/jump-points.json` (exists, pinned in `runtime/manifests/acts-hifi-files.json`) | build-release.sh `--store` |
| No `*.map` source maps | dist | build-release.sh `--store` |
| No `.eduharness/` | dist | build-release.sh (both modes) |
| Debug UI off | `index.html` `DEBUG_UI` forced off; perf panel gated by it (read, not run) | nobody: confirm on sim |

Not checked by any script (lead decides):
- `localStorage['qok-testers'] = '1'` still turns the Jump menu on (`ui-overhaul.js:1292`). A child cannot
  set it in a WKWebView; harmless but it is a hidden feature (Guideline 2.3.1). Recommendation: leave it
  for 1.0 (cloud probes depend on it), note it in this file. **Lead decision.**
- `beta_unsealed` itself does **not** check the flag or jump-points.json. Step 4 below greps the IPA.

## 1. Cloud: make the store payload (lead, on the RC commit)

1. Flip `public/ui-overhaul.js:44` to `window.__QOK_TESTERS__ = false;` (one line).
2. `git rm public/acts-hifi/jump-points.json`.
3. `python3 scripts/acts/write_gate_manifest.py` then `python3 scripts/acts/restamp_cloud_pins.py`
   (ui-overhaul.js and the acts-hifi manifest are pinned); then both with `--check` → exit 0.
4. `sh scripts/build-release.sh --store --no-swap --keep` → last line `RELEASE PAYLOAD OK <digest>`.
   Record the digest. Run the cloud story run / probes against this store dist with
   `localStorage['qok-testers']='1'` where probes need jump points.
5. Commit on the RC branch; the commit message carries the digest.

Keep a TestFlight-only build path: re-flip to `true` on a branch for future tester builds. Never ship
a store build from a branch with the flag `true`.

## 2. Mac: build, verify, upload (tr, Japan evening)

```sh
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
git fetch && git switch -c rel/store-1.0 origin/<RC branch>
sh scripts/build-release.sh --store --expect-digest <cloud digest> --ios     # RELEASE PAYLOAD OK
# Release simulator pass on the canonical iPhone 16 (and iPad mini if the iPad listing stays): new game,
# town, battle, Settings (no "Testers" row), resume.  Capture store screenshots here if wanted (SCREENSHOTS.md).
cd ios/App && fastlane release_candidate        # build only, writes ios/build/rc.sha256, NO upload
```

## 3. Check the IPA before upload (all four must hold)

```sh
IPA=ios/build/questofknowledge.ipa
unzip -p $IPA 'Payload/App.app/public/ui-overhaul.js' | grep -c '__QOK_TESTERS__ = false'   # 1
unzip -l $IPA | grep -c jump-points                                                         # 0
unzip -l $IPA | grep -c 'PrivacyInfo.xcprivacy'                                             # >=1 (see below)
codesign -dv --verbose=2 <unzipped>/Payload/App.app 2>&1 | grep TeamIdentifier              # M969PWP3PU
```

**Found today:** `ios/App/App/PrivacyInfo.xcprivacy` exists in the repo but is **not referenced in
`project.pbxproj`** (no PBXFileReference / Resources entry), so it is probably not in the app bundle.
Memory says build 100 had a separate "privacy commit" bd14d9ab on an unpushed Mac branch; whether that
added the file to the target is UNVERIFIED. Fix on the Mac: drag the file into the App target
(Target Membership = App, Copy Bundle Resources), commit the pbxproj change, rebuild. Apple has not
rejected 99+ uploads without it, so this is a SHOULD, not a hard blocker (GUESS: Capacitor 7's own pod
carries its manifest).

## 4. Upload

Owner authorisation needed (standing TestFlight approval of 2026-11-17 covers TestFlight uploads; the
App Store submission is separate). `fastlane beta_unsealed` rebuilds and uploads (it does not reuse the
RC IPA); re-run step 3 on its IPA (`ios/build/questofknowledge.ipa`) before it uploads, or upload the
verified RC IPA with an upload-only lane as was done for build 100. Then poll ASC → VALID → add to
"Beta Testers" → install on a real iPhone once.

Minimum toolchain: since 28 Apr 2026 uploads must be built with **Xcode 26+ and the iOS 26 SDK**
(Apple upcoming-requirements page). Build 100 uploaded fine after that date, so tr's Xcode meets it.

## 5. App Store Connect: version 1.0 page (Chris, or lead with Chris present)

App Store Connect > Apps > Quest of Knowledge > Distribution > iOS App 1.0:

| Field | Value |
|---|---|
| Build | the store build from step 4 (not a testers-flag build) |
| Screenshots | iPhone 6.9"/6.5" class and iPad 13" (SCREENSHOTS.md); EN + JA localisations |
| Promotional text, description, keywords, support URL, marketing URL (optional), What's New | METADATA.md |
| Copyright | `2026 合同会社ChalkMap` (GUESS on the exact legal name; BLOCKERS B-3) |
| App Review information | sign-in not required; contact name/phone/email (Chris); notes below |
| Version release | **Automatically release this version** (no phased release for a 1.0; manual release only if Chris wants to press the button himself) |

App Review notes (paste):

> No account or sign-in is needed. The app makes no network requests; all content is bundled and saves
> stay on the device. No ads, purchases, links out, chat or user-generated content.
> To reach a quiz: New Game, type any name, pick a grade, start. Walk out of the first village onto the
> grass; a monster battle starts and each attack is a math question. Grade, language (English/Japanese),
> furigana, quiz timer and sound are in the in-game menu, Settings tab.

## 6. App Information page (once per app, not per version)

| Item | Answer | Why / source |
|---|---|---|
| Primary language | English (Japanese added as a localisation) | app record was made in English (`fastlane register`) |
| Category | Primary **Education**, secondary **Games** (subcategory Role Playing if offered); GUESS on the subcategory list | see Kids section |
| Content rights | "Does your app contain, show, or access third-party content?" → **Yes**, and confirm you have the rights | ships the Zen Maru Gothic font (OFL, `public/fonts/OFL.txt`), Phaser and Tone.js (MIT), AI-generated music (Stability community licence held by 合同会社ChalkMap, `docs/MUSIC-INTEGRATION-READY.md`) and generated art. GUESS: Apple's question is about content, not code; "Yes, I have the rights" is the safe truthful answer. |
| Age rating | see section 7 | |
| Privacy policy URL | required for every app (Guideline 5.1.1(i)) | BLOCKERS B-2 |
| Export compliance | **Already answered in the binary**: `ITSAppUsesNonExemptEncryption = false` in `ios/App/App/Info.plist`, so ASC asks nothing. True: the app uses no encryption beyond what iOS provides (no network at all). | Info.plist |
| EU Digital Services Act trader status | must be declared when submitting a new app, even if not distributing in the EU | BLOCKERS B-5 |
| Pricing and availability | see section 10 | |

## 7. Age rating questionnaire (answers from the code)

Apple's 2025 system: tiers 4+, 9+, 13+, 16+, 18+. The table read today puts **Infrequent cartoon or
fantasy violence at 9+, Frequent at 13+**; the same split applies to "Guns or other weapons" and
"Horror/fear themes".

| Section / question | Answer | Basis |
|---|---|---|
| In-app controls: Parental controls | No | none exist |
| In-app controls: Age assurance | No | Declared Age Range API not used |
| Capabilities: Unrestricted web access | No | no web view navigation, no links (grep: every fetch/XHR is a relative bundled path; only absolute URLs are comments) |
| User-generated content / Social media / Messaging and chat / Shared location | No | none |
| Advertising | No | none |
| Mature themes: Profanity or crude humour | None | AUDIT track reads all text; confirm |
| Horror/fear themes | **None or Infrequent: Chris decides** | Haunted Forest, Demon Castle, Demon King; cartoon style |
| Alcohol, tobacco, drugs | None | GUESS: AUDIT to confirm no tavern/ale text |
| Dating and relationships | None | |
| Medical or wellness | None / None | |
| Sexuality or nudity (3 questions) | None | |
| Cartoon or fantasy violence | **Infrequent or Frequent: Chris decides** | every encounter is a turn-based battle with cartoon monsters, no blood; "frequent" is arguable because battles are the core loop |
| Realistic violence; Prolonged graphic/sadistic violence | None | |
| Guns or other weapons | **None or Infrequent: Chris decides** | the hero uses fantasy swords/staves; no guns. GUESS: fantasy melee weapons in a cartoon RPG are usually covered by the violence answer, but answer honestly |
| Gambling, simulated gambling, contests, loot boxes | None | gold is in-game only; chests are fixed, not random paid items (MECH to confirm no random-roll chests) |

Expected result: **9+** (Infrequent) or **13+** (Frequent). Apple says to answer honestly (2.3.6);
do not pick "Infrequent" just to get a lower tier. Look at the rating ASC shows before submitting. A 13+
result next to the owner's target age 6-8 would be a product question for Chris, not a form trick.

## 8. Kids Category: recommendation NO for 1.0

Chris's September answer was "Kids Category, band 6-8". Recommendation for the 31 Dec launch: **do not
join yet; list in Education + Games.** Reasons and consequences:

| If YES (Kids, band 6-8) | If NO (Education + Games) |
|---|---|
| Must have no links out, purchases or "distractions" unless behind a **parental gate** (1.3); the privacy-policy link required inside the app (5.1.1(i)) would have to be gated. No gate exists in the code today: new UI work + design approval + verification, days we do not have. | No gate duty. The in-app privacy requirement can be met with a plain Settings row that shows the policy text inside the app (no link out). |
| No third-party analytics/ads, no PII/device info to third parties, ever, **in every later update, even after leaving the category** (1.3). We already meet this (no network at all). | Same privacy label; no future lock-in. |
| Stricter review; reviewers test the gate. More rejection risk in a holiday week. | Normal review. |
| Listed on the Kids shelf; "For Kids"/"For Children" wording in metadata is reserved for this category (2.3.8). | Cannot use "for kids"/"for children" in metadata (METADATA.md avoids it). |
| Age-band vs rating: if the questionnaire gives 13+, a 6-8 band app is incoherent (GUESS: Apple may reject). | Rating stands alone. |

Joining later (1.1) is easy; leaving is not (the rules follow the app). So: ship 1.0 outside the Kids
Category, add the parental gate in 1.1 and join then if Chris still wants it. **Chris decides (B-4).**

## 9. App Privacy ("nutrition label")

App Store Connect > App > App Privacy > Get Started:

- "Do you or your third-party partners collect data from this app?" → **No, we do not collect data.**
  Label shown: **Data Not Collected**.
- Basis (code read 2026-12-22): no analytics/ads/crash SDK (package.json deps are only Capacitor core/ios,
  Phaser, Tone); Podfile has only Capacitor + CapacitorCordova; no Info.plist usage-description keys, no
  entitlements, no URL schemes; every `fetch`/`XMLHttpRequest` in `public/*.js` loads a bundled relative
  file; no `sendBeacon`, `WebSocket`, `window.open`, `mailto:`. Saves, hero name and settings live in
  WKWebView `localStorage` on the device (`edu-rpg-save`, `edu-rpg-autosave`, `qok-slot-*`, `qok-*`).
  Apple: data that never leaves the device is not "collected".
- Tracking: **No**. `PrivacyInfo.xcprivacy` says `NSPrivacyTracking false`, no domains, no data types
  (but see step 3: not in the target yet).
- Accessibility nutrition labels (if ASC asks): declare only what is verified; GUESS: answer "none" for
  VoiceOver etc. rather than overclaim.

## 10. Privacy policy, support URL, pricing

- **Privacy policy URL**: required (ASC field + inside the app). Text drafts EN/JA are ready in
  `autoloop/day4/store/LISTING-DRAFT.md` §3 (project files); update "kana only" wording to
  "furigana on/off". Host on any public https page Chris controls (e.g. a GitHub Pages path on the
  existing `chrishachisu.github.io` site; that is GUESS/suggestion and needs his OK because it publishes).
- **In-app privacy**: a Settings row "Privacy / プライバシー" that shows the same text offline. Game code
  change: not built yet (lead to commission; needs mockup per the design-lock rule).
- **Support URL**: required. A simple page with contact email + FAQ (draft in LISTING-DRAFT.md §3.3/3.4).
- **Pricing**: recommend **Free** for 1.0. Free apps need only the Apple Developer Program agreement.
  A paid price needs the **Paid Apps Agreement + tax forms + bank account** active in Business, which can
  take days to clear: not compatible with 31 Dec unless already done (B-6).
- **Availability**: all territories **except China mainland** (games there need a government ISBN
  approval number; GUESS that Apple still enforces it, it has since 2020) and, if the DSA trader
  declaration is not done, the EU storefronts.

## 11. Submit and release

1. Version page complete, build selected, App Privacy published, age rating shows a tier, pricing set.
2. **Add for Review** → **Submit to App Review**.
3. Status: Waiting for Review → In Review → Ready for Distribution (auto release) → visible in the store
   usually within a few hours, up to 24 h (GUESS from common experience).
4. If rejected: read the Resolution Center message, fix metadata in place (no new build) or upload a new
   build, reply, resubmit. See TIMELINE.md for how much slack is left.
5. After release: tag the RC commit, record the build number and IPA sha256 in `docs/version-history.md`.

## Sources (read 2026-12-21/22)
- [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) (1.3, 2.3.6, 2.3.8, 5.1.1(i), 5.1.4)
- [Age ratings values and definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions)
- [Kids apps / parental gates](https://developer.apple.com/app-store/kids-apps/)
- [Upcoming requirements (Xcode 26 / iOS 26 SDK since 28 Apr 2026)](https://www.developer.apple.com/news/upcoming-requirements/)
