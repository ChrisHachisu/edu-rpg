# Timeline: getting Quest of Knowledge live by Thu 31 Dec 2026 (JST)

Written Tue 22 Dec 2026 JST. JST = Pacific time + 17 h (Apple's US review clock runs on PT).

## What Apple says (read 2026-12-20/22)

- App Review "typically review[s] at least 50% of submissions in less than 24 hours and 90% in less
  than 48 hours" (developer.apple.com/distribute/app-review). No holiday figure is given.
- **No 2026 holiday notice found.** Apple's developer news page shows no November/December 2026 item
  (our copy may be stale), and a 14 Dec 2026 news article reports none had been posted.
- History (third-party summary, Apple notices from those years): App Store Connect closed to submissions
  23-27 Dec in 2016-2020; since 2021 it stays open with slower reviews around Christmas (2022: 23-27 Dec,
  2023: 22-27 Dec, 2024: 20-26 Dec). **GUESS for 2026: open, slow roughly 19-27 Dec PT.**
- Expedited review exists, but only for a critical bug fix or an event-linked release; a self-set ship
  date is not one of the listed reasons. Do not plan on it. (GUESS whether a new-year release counts.)
- This is the app's **first App Store review** (TestFlight beta review is lighter). First submissions
  are more often rejected for metadata/privacy items than for code (GUESS from common experience); a
  metadata-only fix is answered in the Resolution Center without a new build.
- After "Ready for Distribution", the store listing normally appears within a few hours, sometimes up to
  24 h (GUESS).

## Budget

| Step | Normal | Holiday (GUESS) |
|---|---|---|
| Upload to VALID (processing) | 15-60 min | same |
| Waiting for Review + In Review | under 48 h for 90% | 2-5 days |
| One rejection, fix, resubmit, re-review | +1-2 days | +2-4 days |
| Visible in the store after approval | hours | up to 24 h |

## Dates

| JST date | Plan (PLAN.md) | Store-safe version |
|---|---|---|
| Tue 22 Dec | wave 1 | Chris clears BLOCKERS B-1..B-7 today/tomorrow (URLs, agreements, Kids decision) |
| Wed 23 Dec | Mac build 101, TestFlight | **Build 101 = the store build** (testers flag false, `build-release.sh --store`), upload, VALID |
| Thu 24 Dec | Chris plays 101 | **Submit 101 for App Review with "Manually release this version"** as soon as the ASC pages are complete. Review time runs while Chris plays. (= Wed 23 Dec PT) |
| Fri 25 - Sat 26 | small fixes, build 102 if needed | If Chris finds a release-blocking bug: upload 102, remove 101 from review, attach 102, resubmit (review restarts). Otherwise wait. |
| **Sun 27 Dec 12:00 JST** | RC, Chris approves submission | **Latest safe submission** (= Sat 26 Dec 19:00 PT). Leaves about 4 days: enough for one normal-holiday review, **not** enough for a rejection round. |
| Mon 28 - Wed 30 | Apple review | Answer any rejection within hours. |
| Thu 31 Dec | live | Chris presses Release (manual) or it auto-releases on approval. |

**Latest safe submit date: Sun 27 Dec 2026, by 12:00 JST.** Recommended submit: **Thu 24 Dec JST**
(with manual release), which leaves room for one rejection-and-resubmit cycle. Submitting on Mon 28 or
later makes 31 Dec a coin flip; after Tue 29 it is unlikely.

Notes:
- The plan has the store build on Sun 27. Moving the store build to build 101 (Wed 23) is the single
  biggest timing gain. Chris's one-build-a-week habit (memory, 2 Dec) would then make 102 an exception he
  must OK.
- Manual release lets Apple approve while Chris is still deciding; he releases with one button
  (App Store Connect > app > iOS App 1.0 > Release This Version).
- Nothing in this plan submits anything: submission needs Chris's explicit go (AGENTS.md).

## Sources
- [App Review (50% < 24 h, 90% < 48 h; expedite reasons)](https://developer.apple.com/distribute/app-review)
- [Request expedited review](https://developer.apple.com/help/app-review/after-submitting-for-review/request-expedited-review)
- [App Store holiday review times 2026 (no 2026 notice as of 14 Dec; past windows)](https://applescoop.org/story/app-store-review-holiday-slowdown-2026-dates-developers)
- [MacRumors 2024: longer review times during the holidays](https://www.macrumors.com/2024/12/02/app-store-review-times-holidays/)
- [MacRumors 2021: submissions accepted through the holidays](https://www.macrumors.com/2021/11/08/app-store-connect-open-this-holiday-season/)
