# Build 28 public launch candidate

This integrates the exact source from PRs #1545, #1546, #1547, #1548, #1549 and the read-only pilot preflight from #1550. Conflicts in Feed, Market and deployment configuration are reconciled. Private build profiles and production-only deployment discipline are preserved.

## Production launch availability
- Photo Stories: followers remain the default. Authors can explicitly select the eligible signed-in community audience. Verified production RLS requires approved, unexpired, photo-only Stories, paid authorized Feed access and bilateral-block protection. API checks verified session, MFA, policy and image moderation. No anonymous or private Story publication.
- Premium Player Market and private personal Arena attendance: existing server membership, adult/account verification, privacy and unverified status are retained.
- HoopGroups realtime: all eight participating tables are in the production publication and have row-level security; the existing client channel policy and fallback polling remain in force.
- Feed publication receipts: existing production server flag and service-scoped publish receipt RPC; native production candidate explicitly enables the receipt client.
- Individual comment Checks/shares: production authenticated RPCs present, anonymous execution denied. Native/web production flags enable the existing protected interfaces. Exact universal link routing still needs iPhone confirmation.
- Authenticated data export: production server flag and active database export worker verified. The candidate enables the existing private export fulfillment entry, not new export formats.

The production web flags for Photo Stories/community audience and existing comment actions were staged separately. A main deployment is still required. No production build or store release started.

## Unresolved release requirements
- HoopReels remains a launch blocker: production intake, review, worker, publication and cleanup disabled, budget zero. The owner authorized a conditional ten-submission pilot. Preflight workflow does not initiate processing or publish content. Verify protected environment, production worker, owner/global submission cap, approved media, moderation and signed playback; then explicitly activate.
- Video Stories require a verified production review worker and media lifecycle. Photo Story availability does not establish video acceptance.
- Comment attachment upload/erasure/export v9 remains gated pending production acceptance. Free basic DM remains gated pending account lifecycle/privacy integration (#1543); paid existing messaging is not changed.
- Private career claims, verified arena attestation, game schedule provider, new trial and any provider-specific unsupported flows remain held pending corresponding acceptance. Do not bypass entitlements or expose user data to make a feature "public".
- Volume 01 source from #1552 is now consolidated into this branch, with the shared Metro watch folder, rewards fixture, and deployment holds. All production rewards gates remain off pending actual-schema lifecycle integration, localization, and physical acceptance.
- The held DM-1 privacy candidate from #1543 is consolidated for review only. The reader retains v9 negotiation and rejects basic DM rows under other scopes; worker/finalizer wiring, archive adapter, case-retention decision and production cutover remain outstanding.
- Physical owner acceptance follows the final source/production verification and build. Do not release publicly on CI alone.

## Consolidation evidence (2026-12-18)
The prior Build 28 lint errors were unnamed native test mocks; the four native regressions had superseded expectations for community photo flags, relative timestamps and directory/Feed chrome. Corrected assertions retain the intended access and inset boundaries. Production read-only Supabase metadata confirmed the rewards-source columns and functions exist, and feed_posts has no permissive authenticated insert/update policy. Reel config is still fully disabled, with lifetime budget/used both zero. These checks do not establish actual-schema migration or signed client acceptance. No production SQL, deploy, OTA or EAS build was triggered.

Owner decisions: season starts on the actual UTC public launch date; DM report retention uses minimized case details and reviewed/redacted evidence, with originals only under justified active holds. Pilot intake cap candidate is source-only and remains disabled; provider/worker acceptance and privacy lifecycle wiring remain required.
