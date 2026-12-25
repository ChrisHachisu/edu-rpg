# Blockers only Chris can clear (Quest of Knowledge 1.0, target live Thu 31 Dec 2026 JST)

Written Tue 22 Dec 2026 JST. Ordered by how early they must be done. "ASC" = App Store Connect
(appstoreconnect.apple.com), signed in as the **Account Holder** of team M969PWP3PU (合同会社ChalkMap /
ChalkMap G.K.) unless an Admin role is enough. App: "Quest of Knowledge", ASC app id 6785524760.
**GUESS** marks menu paths not read on Apple's pages today.

## Do first (today/tomorrow, before the store build)

| # | What | Where exactly | Why it blocks | Default if Chris says "you choose" |
|---|---|---|---|---|
| B-1 | **Agreements current** and membership active: accept any pending Apple Developer Program License Agreement update (Apple required accepting the updated licence for the Japan iOS changes by 17 Mar 2026); check renewal date | ASC > Business > Agreements (pending items show a banner); developer.apple.com > Account > Membership details | ASC blocks submission while an agreement is pending; an expired membership removes apps | none: Account Holder only |
| B-2 | **Privacy policy URL + support URL + contact email**: approve the texts (EN/JA drafts in project files `autoloop/day4/store/LISTING-DRAFT.md` §3, update "kana only" → "furigana on/off") and say where to host them | Host: any public https page he controls (suggestion: a path on his existing GitHub Pages site; publishing needs his explicit OK). Then ASC > app > App Information > Privacy Policy URL (EN and JA localisation), and iOS App 1.0 > Support URL | Privacy policy URL is required for every app (5.1.1(i)); support URL is a required field | lead publishes on GitHub Pages after his OK |
| B-3 | **Publisher / copyright name** and **App Review contact** (name, phone, email) | ASC > iOS App 1.0 > Copyright; App Review Information > Contact | required fields; the seller name shown on the store comes from the developer account and cannot be changed here | `2026 合同会社ChalkMap` (GUESS on exact legal spelling) |
| B-4 | **Kids Category: yes/no** and the **age-rating judgement calls** (cartoon/fantasy violence Infrequent vs Frequent; horror/fear None vs Infrequent; weapons None vs Infrequent) | ASC > app > App Information > Age Rating (Edit) and Category; Kids band appears in the age-rating flow (GUESS) | Kids = parental gate required before submission (not built). Violence "Frequent" gives 13+ | **Not Kids for 1.0** (Education + Games), answer violence honestly (likely Infrequent → 9+; Chris must agree) |
| B-5 | **EU Digital Services Act trader status** (account-level, and per app) | ASC > Business > Agreements tab > Compliance > Digital Services Act > Complete Compliance Requirements; per app: Apps > Quest of Knowledge > General > App Compliance > Digital Services Act > Edit | must be declared to submit a new app; a trader (selling as a company: likely yes) needs address/phone/email published and Apple verification, which forum reports in 2026 say can sit "In Review" for weeks, blocking EU storefronts only | if the ChalkMap account already declared this for its other app, nothing to do; if not and verification is slow, launch outside the EU first |
| B-6 | **Pricing**: Free or paid | ASC > app > Pricing and Availability > Price Schedule | Paid needs the **Paid Apps Agreement + tax forms + bank account** active (ASC > Business), which can take days | **Free** |
| B-7 | **Availability** territories | ASC > app > Pricing and Availability > App Availability | games in China mainland need a government approval number (GUESS that Apple still enforces it) | all territories except China mainland |
| B-8 | **iPad: keep or drop** | decision only; dropping = `TARGETED_DEVICE_FAMILY = 1` on the Mac before the store build | keeping needs an iPad sim pass (never run on this tree) + 13" screenshots | GUESS default: keep only if the iPad pass runs Wed 23; else iPhone-only for 1.0 |

## During the build (Wed 23 - Thu 24)

| # | What | Where | Why |
|---|---|---|---|
| B-9 | **Approve the in-app privacy access** design: a Settings row "Privacy / プライバシー" showing the policy text offline (no link out, so no parental gate needed outside Kids) | mockup from the lead (design-lock rule) | 5.1.1(i) wants the policy "within the app"; game code change, not built yet |
| B-10 | **App Privacy questionnaire**: answer "No, we do not collect data" and **Publish** | ASC > app > App Privacy > Get Started / Edit, then Publish | required before submission; Account Holder/Admin (GUESS on role) |
| B-11 | **Content rights** answer and comfort with AI-generated music/art in a public release | ASC > app > App Information > Content Rights | he must confirm the rights (Stability licence held by 合同会社ChalkMap; OFL font; MIT engines) |
| B-12 | **Approve metadata + screenshots** (METADATA.md, SCREENSHOTS.md), JA name ちしきのぼうけん (availability of the name in ASC is unknown until entered) | ASC > iOS App 1.0, language menu English / Japanese | his product voice; names must be unique on the store |
| B-13 | **Explicit go to submit for review** and choice of Manual vs Automatic release | ASC > iOS App 1.0 > Add for Review > Submit | AGENTS.md: no ASC change without explicit authorisation |

## Lead/Mac items (not Chris, listed so nothing is missed)
- Store payload: flag false, delete `public/acts-hifi/jump-points.json`, regenerate manifest + pins,
  `build-release.sh --store` (RELEASE-CHECKLIST.md §1).
- `PrivacyInfo.xcprivacy` is in the repo but **not in the Xcode target** (no pbxproj reference): add it on
  the Mac (RELEASE-CHECKLIST.md §3).
- IPA greps before upload; Xcode 26 / iOS 26 SDK required since 28 Apr 2026 (tr already met it for build 100).
- Fix item `UIRequiredDeviceCapabilities = armv7` (legacy; build 100 passed, so optional: change to arm64).

## Sources
- [DSA trader requirements (paths, roles)](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements)
- [Forum: DSA verification stuck "In Review", app blocked in EU (2026)](https://developer.apple.com/forums/thread/861034)
- [App Review Guidelines 1.3, 5.1.1(i)](https://developer.apple.com/app-store/review/guidelines/)
- [Apple developer news (Japan licence update by 17 Mar 2026)](https://developer.apple.com/news/)
