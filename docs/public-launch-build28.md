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
- **Full HoopStories is a Build 28 launch blocker alongside HoopReels.** A photo-only rollout does not qualify. Do not mark the release ready until the signed mobile app and deployed website pass the HoopStories acceptance below.
- Comment attachment upload/erasure/export v9 remains gated pending production acceptance. Free basic DM remains gated pending account lifecycle/privacy integration (#1543); paid existing messaging is not changed.
- Private career claims, verified arena attestation, game schedule provider, new trial and any provider-specific unsupported flows remain held pending corresponding acceptance. Do not bypass entitlements or expose user data to make a feature "public".
- Volume 01 source from #1552 is now consolidated into this branch, with the shared Metro watch folder, rewards fixture, and deployment holds. All production rewards gates remain off pending actual-schema lifecycle integration, localization, and physical acceptance.
- The held DM-1 privacy candidate from #1543 is consolidated for review only. The reader retains v9 negotiation and rejects basic DM rows under other scopes; worker/finalizer wiring, archive adapter, case-retention decision and production cutover remain outstanding.
- Physical owner acceptance follows the final source/production verification and build. Do not release publicly on CI alone.

## Consolidation evidence (2026-12-18)
The prior Build 28 lint errors were unnamed native test mocks; the four native regressions had superseded expectations for community photo flags, relative timestamps and directory/Feed chrome. Corrected assertions retain the intended access and inset boundaries. Production read-only Supabase metadata confirmed the rewards-source columns and functions exist, and feed_posts has no permissive authenticated insert/update policy. Reel config is still fully disabled, with lifetime budget/used both zero. These checks do not establish actual-schema migration or signed client acceptance. No production SQL, deploy, OTA or EAS build was triggered.

Owner decisions: season starts on the actual UTC public launch date; DM report retention uses minimized case details and reviewed/redacted evidence, with originals only under justified active holds. Pilot intake cap candidate is source-only and remains disabled; provider/worker acceptance and privacy lifecycle wiring remain required.


## Build 28 HoopStories acceptance (photo and video required)

Use the existing HoopStories, HoopFeed and HoopCam flows. Neither a staged upload nor a technical processing receipt is published content.

- Capture a photo and a video in HoopCam, and select the same media types from the gallery. On mobile and web, verify that eligible members can publish and view the resulting Stories. No unsupported account, blocked viewer or signed-out session should see a protected story or obtain its media URL.
- Verify automatic moderation for photos and both the visual and audio tracks of video. Bind each decision to the exact immutable reviewed asset. Validate successful transcode/playback and fail-closed handling of rejection, unavailable moderation and changed assets. Manual staff review and FFmpeg inspection alone do not meet the automatic moderation requirement.
- Verify 24-hour server expiry, audience controls, secure playback and revocation, reporting, blocking and author muting. Replies, reactions, sharing, tags and mentions must not widen the original audience or turn an expired Story into a durable copy.
- Verify animated rings, viewed/unviewed state, immersive playback, swipe, segmented progress, hold to pause, authorized realtime updates, and real notification receipt. Story alerts must route to the exact authorized Story or a safe unavailable state after expiry or access loss.
- Record the deployed production revision, enabled server/worker and client configuration, and signed iPhone test evidence. Keep production flags unchanged until the missing production workflow and privacy protections pass; do not weaken membership or approve an unreviewed asset to make the checklist pass.

Retire pilot-specific allowlists and caps only after essential acceptance passes and the production rollout is approved. Pilot removal does not change permanent Free, Pro and Premium entitlements, safety limits, account-verification gates, or access to private data. Keep database, provider and moderation failures closed until they are resolved.
