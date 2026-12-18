# HoopCheck flagship acceptance: Speed first

Status: source work only. No iPhone or Android release measurements are claimed.
Intelligence and iOS/social restyling remain behind Speed acceptance.

| Check | Target | Latest release device measurement |
|---|---|---|
| iPhone first real content / interactive / warm | ≤1.5 s / ≤2.0 s / ≤600 ms | Not measured |
| Mid-range Android first real content / interactive / warm | ≤2.5 s / ≤3.5 s / ≤1.0 s | Not measured |
| Directory full fling and 60 s HoopFeed session | 120/60 fps, ≤1% dropped, zero blanks/flashes/shifts | Not measured |
| Feedback for Check, Save, Follow, Post, Comment | <100 ms with inline rollback | Not measured |
| Initial compressed JSON, excluding images | Feed ≤150 KB; directory ≤100 KB; profile ≤80 KB | Not measured |

Record the before/after clips on the same phone and a release build, five cold launches each. Start at app launch; record first real content (not the skeleton) and the first visible response to an attempted tap separately. Record the median and any wrong-color frame. Repeat Asphalt Standard and Light; spot-check the other themes and modes. Record a continuous full-directory fling and 60 s feed scroll with the profiler overlay. Attach the raw clips and exact build IDs. Use airplane mode for the 3 team + 1 profile recap and rollback. CI, a frame callback, or a seeded-data demo are not measurements.

## This candidate

- A1: show a neutral Home-shaped skeleton ahead of session restore; it contains no account data or actions. Startup push hooks retain their existing account gates but are handed an owner only after a frame opportunity. This does not remove the auth, app-lock, or MFA shield.
- A2: team and player recyclers use their list key extractors without remounting the complete visible row when the recycled item changes. Image-state identity remains URI-bound. FlashList v2 does not support v1 size estimates; record actual row geometry in the release profiler, and do not add the obsolete prop as a proxy for measurement.
- A3 audit: confirmed existing owner/token-bound in-flight reads and public directory cache. Do not persist protected player, notification, HoopFeed, or entitlement data without a separately verified policy. Feed optional engagement work currently gates the next cursor for non-Saved tabs. Reviews, payload sizes, cursor migration and actual SQL plans remain unmeasured. No production SQL or flags were changed.
- Remaining A2: native comments still map retained pages inside a scroll sheet. Virtualization must retain sheet gestures, sticky composer, and exact-thread/private-content fences. Remaining A1/A6: startup bundle/drain profile and measured device-tier adaptation. No dependency was added in this change.
