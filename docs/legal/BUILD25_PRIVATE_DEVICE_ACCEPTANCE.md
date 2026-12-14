# Build 25: private device acceptance (not authorized to start)

**Build 25 and public launch are locked.** Use the exact green commit on [draft PR #1379](https://github.com/jacoriejay-afk/Hoopcheck/pull/1379). The profiles are prepared; this document does not authorize a signed build, upload, production change, OTA, or distribution.

- **iOS:** `build25-private-ios` is a store-signed artifact intended only for the approved internal TestFlight group, with no automatic submission or public release. A separate signed build and explicit submission approval are required.
- **Android:** `build25-private-android` produces a privately installable APK, not a Play Store submission. Both variants use EAS `preview`, a separate `build25-private` update channel, and the existing app identity. The private profiles refuse production origins and require matching `HOOPCHECK_APPROVED_PREVIEW_SUPABASE_ORIGIN` and `HOOPCHECK_APPROVED_PREVIEW_API_ORIGIN` in the preview environment. Confirm the billing sandbox and required provider switches separately before building. Never substitute live data or add signing keys to source.
- HoopCam and branded local export are enabled for eligible users. Receipt posting, Reel submission/publication, and actual deletion/export are explicitly held in these base profiles. A closed switch passes only an absence/safe messaging check, **not** the real feature. Test those flows only in an approved, production-compatible private environment with the approved feature gates and providers configured. No OTA channel is redirected.

## One essential signed-device pass

Record exact commit and build ID, OS/device, locale, and one result per row. Use neither a browser fixture nor the unsigned guest iOS Simulator to close a row. Use dedicated test accounts and approved synthetic media. Stop on data exposure, duplicate publication, wrong entitlement, or a failed privacy deletion.

| Check | What must work |
|---|---|
| Install, reopen, sign in | Verify build identity; start fresh and resume after backgrounding; sign out. Approved Liquid Glass themes, long names, reduced transparency/motion, and navigation show correctly. |
| Search and localization | Men’s and women’s search/filter results open the correct club/league from a native name or alias; spot-check one right-to-left language and Unicode input. Do not validate staged records as live data. |
| HoopCam and HoopFeed | Record, edit a Unicode/rotated overlay, save/reopen a draft and compare export to preview. Where receipt posting is authorized, interrupt one publish, recover the exact receipt and verify one post. |
| HoopReels and community | With an approved provider and entitled test account, go from consent and upload through moderation to signed playback, reporting, and withdrawal. Confirm disabled or unauthorized access never exposes playback. From two approved accounts, check private-group create, invite/accept, send/read, retry without duplicate, removal and visibility; confirm a removed account cannot refresh the group. Distinguish scoped polling from push and report a missing notification rather than marking it passed. For direct chats and camera, test notification after a cold launch, permissions, lens switching, capture/retake, actual cropped still sharing, and receipt-backed publication. |
| Billing | iOS sandbox purchase and restore Pro/Premium; prices match the storefront and entitlements update for the right account. The private Android APK does not enable the development-only Play sandbox runtime. Record Android billing separately on an approved isolated test candidate; no real purchase. |
| Privacy | On a separate disposable account and approved scope, request/export and download the owned data; then request deletion and verify sessions, Storage/API absence, provider cleanup and supported completion. Do not use a real member. |

## Owner or provider action

1. Confirm Apple/Google account access, legal agreements, privacy/safety disclosures, internal tester access, and the approved sandbox credentials and preview bindings. Authorize each private signed artifact and any TestFlight submission separately.
2. Approve the retention and disclosure map (billing, third-party content, historical media, transferred records and legal holds), responsible privacy/child-safety contact, completion-mail settings and the account erasure scope. Approve the production-equivalent rehearsal environment, scheduler and exact packages only after independent before/after proof. Storage catalog is narrowly version-aware; it does not remove legacy ownerless media or version history.
3. Authorize provider scope, retention and credentials for a private Reel trial and inspect one moderated sample end-to-end. The production Reel catalog is absent and remains disabled. Do not enable broad catalog or ingestion based on signed compilation.
4. Approve final directory scope and any future import only after current catalog checks and canonical league targets. The German second-division clubs are verified against league sources but still held because their live league target is missing.
5. Approve or decline public launch only after exact-head CI, signed-device evidence, provider and privacy acceptance, and store review are recorded in the [launch register](BUILD25_PUBLIC_LAUNCH.md).
