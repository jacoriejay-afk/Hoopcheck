# Volume 01 — TIP-OFF (review candidate)
This is a **90-day** inaugural season, starting on the actual public launch date (UTC), as approved by the owner on 2026-12-18. No hosted migration, product billing change, Vercel deploy, Expo build/OTA or public release is authorized by this PR.

## Implemented behavior
- One authenticated, server-clock daily check-in (+10 HP); 5 check-ins in each season-relative seven-day week (+100 HP).
- 3/7/14/21/30/60/90 actual check-in milestones; 100 HP at 3 days and 500 HP at 30 days. At 14 and 21 days unlock ring and profile theme. An earned reward remains in the collection after the season. One paid-with-points protection token can bridge only yesterday, after a real check-in two days earlier, and never earns points or advances actual-day count. No credit from device time.
- Daily caps for approved original Feed publications, approved active Stories, publication-eligible reviewed Reels and verified venue check-ins; a single completed-profile award. Activity reconciliation is explicit on the Rewards screen (check-in or refresh), not on every Home request. Deleted/expired Stories before reconciliation do not earn; previously earned points remain. Reels and Arena awards have independent disabled defaults. Auto-approved Reel integration requires exact production catalog parity review; only staff-reviewed eligible catalog rows are recognized by this candidate.
- Server rules award and spend points atomically, with the account deletion advisory fence, MFA + active-session checks, private data, fixed reward costs, no client-defined amounts/dates/actor, idempotent replay and no negative balance. Reward IDs are independent of Founder, Premium and verification. No subscription, payment, provider upload or visibility permission is changed.
- Shop: 750 HP one-time gold profile kit, 1,000 HP one-time streak protection; equipped cosmetics and selected badges use the existing public-player visibility/block boundary. HoopRank is opt-in and private (rank against other opt-ins, based on cumulative earned HP; no participant names exposed).
- All HP are nontransferable, cannot be purchased, have no cash value, and are not redeemable outside the season. Archive remains readable and cosmetics remain selectable. Future volumes and a lifetime 365-day collection are separate policy work, not implemented by resetting this season.
- Profile/team discovery placement, seven-day and month membership promotions, merchandise discounts, sponsored gear/training/tickets, and role-specific commercial perks remain catalogue previews, with no ability to redeem/charge HP. They require inventory, fair discovery placement, consumer offer terms, role authorization and store/Stripe entitlement fulfillment review. Never grant a paid tier from a points ledger or overwrite existing subscription state.

## Release gates
1. Run isolated PostgreSQL fixture and existing required repository web/mobile CI. Inspect actual schema ACL, the source RLS boundary (no permissive authenticated feed insert/update), authoritative moderation, review/catalog publication, verified arena issuance, and existing worker fingerprints. Adversarial check-in/redeem retries and concurrent calls must remain idempotent.
2. Review the candidate on an isolated actual-schema restore (not production). Preserve RLS, existing Founder/profile badge and membership entitlement functions byte-identically. Verify deletion freeze shares seed 17001; cascade all five owner tables at auth deletion. Include private export projection `hoopcheck_rewards.export_owned(owner)` in the existing approved account export scope and verify independent residual erasure. Web and iPhone offer a separate user-initiated rewards-only export with a validated, owner-only projection. The separate download does not fulfill account-wide export integration. Do not flip `privacy_reviewed` before approved scope and verification.
3. Check narrow/wide iPhone screens, dark/light and RTL, profile entry + avatar adornment, rank opt-out, account switching, offline/reopen, UTC midnight and season archive. New UI copy is English and needs the localization rollout for the 19 supported languages.
4. Only after owner approval, install reviewed SQL, set the actual public launch date in UTC (no retroactive awards), and independently set the privacy-reviewed and enable gates. Reels/Arena award flags remain false until their own provider/issuer acceptance. Configure `HOOPCHECK_VOLUME01_ENABLED` on the backend, and `NEXT_PUBLIC_HOOPCHECK_VOLUME01_ENABLED` / `EXPO_PUBLIC_HOOPCHECK_VOLUME01_ENABLED` for the reviewed production builds. Defaults are off.
5. No merge that implicitly deploys. Only production main may eventually deploy. Preview deployment is explicitly disabled for this candidate.

## Season control

`hoopcheck_rewards.set_season_enabled(true)` is restricted to the database
operator. It requires the separate privacy-review flag and sets the first
launch date from the server's current UTC day. Pausing with `false` and
resuming with `true` retain the original date and all earned records.
The function does not perform privacy review, deploy applications, or turn
on Reels or Arena awards. Invoke it only at the approved public launch.

## Operational rollback
Set the server and database enable gates false to immediately fail closed. Do not drop earned rows after public launch; preserve user exports and collection data pending reviewed retention policy. The review-only candidate is additive and is not an automatically applied Supabase migration.
