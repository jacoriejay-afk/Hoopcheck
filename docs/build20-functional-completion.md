# Build 20 functional completion — single held candidate

Baseline: main dcc8ba04ae411614528edeebd7ccad276c48b3f0, preserving the installed Build 19 source 590c35b56e8ab9da510605f4d6bdc3e74e254694 and later website design changes. Production migration 20261203190748 and accepted database evidence remain unchanged. No new features, production deploy, paid build or blind flag activation.

## First repair: manual Travel Mode
- Existing screen, country discovery, owner-token binding, opt-out and confirmed readback retained.
- Production catalog inspected read-only: native2_travel_preferences exists, FORCE RLS is enabled, anon cannot read, authenticated select/insert/update allowed subject to owner/session/MFA policy. This is not runtime acceptance.
- Replace its permanent client false with exact explicit build-time opt-in EXPO_PUBLIC_HOOPCHECK_MANUAL_TRAVEL_ENABLED=true. All other native2 switches remain hard-held. No EAS setting changed. Test unset/malformed/false and true, existing owner/cross-owner/opt-out and session tests. Signed device with dedicated account, actual save/readback and opt-out, negative role/session tests required before enabling for release.
- Do not apply old schema candidate #1295 again merely because it is still open.

## Remaining functional acceptance and repair backlog
| Feature | Verified finding / next concrete gate |
| --- | --- |
| HoopFeed | Real signed account post, reply, edit, media, reporting/block and role/entitlement journeys; preserve existing gates. |
| HoopGroups | Eight production tables and authenticated access RPCs exist; check actual EAS and web switches independently, private/guest/blocked access, group/channel/post/reply/read-marker and realtime acceptance. |
| HoopChat | Read/unread RPCs exist; check request acceptance, delivery, same-account and cross-owner behavior, push and read markers. |
| Player Market | Public dispatcher present but authenticated EXECUTE denied; hard backend hold. Review isolated least-privilege execution design and real authorized operation contract; never grant existing invoker blindly or substitute service-role transport. |
| Arena | Attendance table owner-read only; check-in RPC protected, venue/attestation and authorized review required. Native and server hold must remain pending evidence. |
| HoopReels | Native hard hold and separate server catalog hold, creation hard-held. Verify signed provider source, rights, moderation, focus/expiry, eligible and blocked account behavior, then release gates separately. |
| Highlight Camera | Native hard hold; verify branded export, local capture, cleanup and permission handling on signed device. |
| Verification Video | Native hard hold, private processing and staging tables present; verify configured real validator/safety screening worker, finalization/reviewer consent and retention; no raw upload or mock clearance. |
| Trust Score / Watchlist | Both snapshot tables present; history and model configuration gated. Verify current score, snapshot, watch preferences, notification deduplication. |
| Player Passport / Team HQ | Verify real role/entitlement and owner/nonowner read/write/share workflows. Verified roster table team_roster_spots not present; do not invent roster data. |
| Live Games | Provider credential names and seven infrastructure tables present; verify licensed mapped schedule, scores, freshness and fallback, no synthetic data. |
| Notifications and membership | Real delivery and StoreKit sandbox purchase/restore/refund/session isolation; preserve production subscription contracts. |

CI is not device or provider acceptance. Record exact candidate SHA, role/tier, actual connection and observed results per feature; no release or build until remaining blockers resolved and owner authorizes next paid build. Keep existing holds and accepted migrations.

## Repair increment 2 — scoped transport and activation contracts

- Arena check-in rejects oversized bearer values, redirected or mismatched final response URLs. Regression fixtures cover the exact first-party endpoint and consent; Arena's existing read/submission and server gates remain off pending actual venue/attestation and signed-device acceptance.
- Curated HoopReels playback uses an explicit default-off native build-time opt-in (EXPO_PUBLIC_HOOPCHECK_CURATED_REELS_ENABLED=true). The existing verified membership/block scope, server acceptance switch, Mux pilot allowlist, signed moderation-cleared HLS source and expiry restrictions remain intact. Creation stays disabled. No provider configuration changes or provider calls.
- Identity status transport rejects malformed/oversized tokens and mismatched or redirected responses. Existing same-account exact-token and provider status checks remain. This is not verification video activation.
- Source-level regression fixtures were updated. Real iOS redirect/response URL behavior and full exact-head checks remain required. Do not mark these features functional solely because code or tests are present.

## Repair increment 3 — career, community, verification, scores and push

- Career claims/private Passport history: exact response URL, bounded bearer, cancellation and same-account token replacement checks. Tests retain existing missing-endpoint errors and pending-only claim payload.
- Verification video: exact first-party staging response, bounded bearer, owner-session pinned pending-request lookup and recheck after camera authentication. No change to held processing/worker activation.
- HoopGroups: revalidate the initiating bearer after auth and after resolving discussion links; discard stale catalog results before applying to the UI.
- Live Games: free-player listing preserves provider_source and score_updated_at, with missing-column-only compatibility fallback. Read-only production catalog confirmed these two columns; score_source is not a column in fan_live_games. Do not fabricate fallback scores or modify provider ingestion.
- Push notifications: install the existing expo-notifications config plugin, default channel hoopchat, no background remote notifications; project ID falls back to app config; initialize Android channel before permission lookup for opted-in users. Independent provider acceptance remains off. Expo SDK 54 docs: https://docs.expo.dev/versions/v54.0.0/sdk/notifications/ . Actual signed entitlements, credential and device delivery still required.
- Regression tests added; source changes are not release activation or signed-device acceptance. Existing production, Build 19, canonical ledger, and other developer work remain unchanged.

## Repair increments 4–5 — split supported features and connect the private worker

- Shared career roster history is separately configurable with EXPO_PUBLIC_HOOPCHECK_ROSTER_HISTORY_ENABLED=true. Its reader skips the unprovisioned team_roster_spots table when opportunities are held, and does not imply verified current rosters. The historical fixture flag still covers both paths. No production flag changed.
- Local Highlight Camera requires both existing native camera and branded-export flags. A missing renderer blocks entry before recording. Arena manual status/submission uses the existing Arena configuration; verification capture requires camera and private-submission opt-ins together. Default remains denied, independent server gates and consent remain mandatory.
- Added scripts/run-verification-video-worker.mjs and its test to the existing NATIVE-2 gate. Explicit opt-in, expected Supabase project, matching service JWT shape, two distinct locally present digest-pinned validator/safety images and one-claim operation. No scheduled jobs, secrets, new service or provider calls. CLI exit 0 for idle/pending review, 2 for reconciliation, 1 for failure. The CLI's JWT decode is a configuration check only, not server authentication. Actual offline screening capability and provisioning of approved images remain external prerequisites. Never set the worker or staging switches until real processing/review/cleanup acceptance.
- Player Market catalog: all eight private tables have forced RLS with zero policies, and the dispatcher and private operations deny authenticated execution. Must establish a reviewed least-privilege execution role, actual-schema policy and quota acceptance before activation; do not solve by service-role substitution or broad grants. Existing tests run as privileged fixture owner and are not caller acceptance.
- Production user_watchlists has all four advanced boolean columns with false defaults. Existing basic follow behavior remains available; advanced UI/notification producer activation remains pending. No additional migration was executed.

## Repair increment — broader recovery and search compilation

- Web search history captures a non-null account ID for its nested storage listener; fixes the exact-head production-build TypeScript diagnostic, with no change to history storage or privacy.
- Web and native HoopGroups dispose failed, timed-out or closed realtime subscriptions. Existing verified polling performs the next membership/visibility read before any re-subscription; stale callbacks are ignored. Private channels stay polling-only, and publication/flag acceptance remains held.
- Existing roster forward-only candidate and isolated fixture, Player Market dispatcher/transactional quota candidates, Arena review candidate and Trust Score/watchlist reconciliation remain review-only. They are not missing source files and must not be replayed as migrations. Runtime least-privilege grants, actual-schema checks, provider configuration, signed-device acceptance and operational rollout are outstanding.

## Remaining implementation handoff

See [the eight-workstream implementation readiness and handoff](build20-implementation-readiness.md) for source inputs, missing implementation prerequisites, acceptance criteria and execution order. This is not a release approval.

## Advanced Watchlist preference implementation (held)

- Added a team-only, default-off advanced preference UI and readback contract for roster openings, payment warnings and advanced mute. Independent preference mutations preserve existing basic notify aggregation, follow state and Trust Score preference; new rows retain database defaults. Compare-and-set checks include all advanced fields, old-schema reads fall back only for missing-column errors. Tests cover malformed, unset flag, unfollowed, missing row, mute/unmute and stale readback. Do not activate until current-schema grants, actual notification routing, mute precedence across all producers and approved data sources are proven. No roster/pay-warning producer or real notification delivery is claimed.

## Team HQ roster board implementation

- Web roster board now binds reads and writes to an exact verified caller session and team, checks approved claim and canonical adult/normal role, scopes and validates returned rows, rejects expired or mismatched listings and confirms saved values. Added owner close workflow, with the database creator/claim/session policies authoritative and no raw creator projection or delete. Session changes cancel and clear stale data/drafts; uncertain writes reload without blind retry. Existing read-only native research remains separate from independently verified current roster. New regression suite in existing CI; actual-schema, signed-role and privacy acceptance remain mandatory; no hosted migration or activation.

## Verification browser and roster response repair

- Preserved concurrent Team HQ roster authoring changes. A malformed, duplicate, wrong-team, expired or oversized roster response now fails closed instead of silently discarding rows and showing an empty board. Added explicit page fixtures. Actual roster table authorization/activation remains held.
- Fixed observed loopback Verification Center browser navigation race (net::ERR_ABORTED) by waiting for the real visible login form and asserting the committed origin, path and return target. All authenticated submission/recovery assertions remain; no CI bypass or production change. Fresh exact-head CI required.

## HoopReels staff moderation hardening

- Moderation now checks the exact verified bearer, confirmed non-anonymous identity, authenticated non-OAuth claims, existing MFA policy, active session, normal moderation status and current staff role. Recheck before the existing atomic hide RPC; the privileged client is created only after those checks. Limit actual request bytes even without a length header, require exact true RPC confirmation. Expanded mocked tests. This does not enable publication, change any SQL, or prove provider/device acceptance; a staff-role change concurrent with the final service RPC still requires actual-schema authorization review.

## HoopReels publication visibility repair

- Recheck caller-scoped approved post visibility, block and archive state after enrichment and fresh entitlement checks before returning signed playback. Deny malformed/duplicate rows, omit unexpectedly returned fields, and do not deliver a newly changed author from a previous source. Regression covers late blocks, archives, moderation removal, author change and malformed response. No new media creation, provider provisioning, actual signed playback or release activation is claimed.

## Arena review eligibility repair

- The held admin review queue now narrows displayed evidence to the actual game's scheduled/started/end timestamps and check-in window, requires an enabled issuer mapped to the exact venue and excludes already consumed attestations. Issuer/replay reads are batched across the bounded queue. The transactional review RPC remains authoritative and can reject state changes after a queue read. No issuer, venue or evidence provisioning, migration, release activation or hosted writes were performed. Regression fixtures added; actual schema and real issuer/venue acceptance remain open.

## Trust Score notification recipient completeness

- Both held Trust Score notification producers now share bounded stable-key pagination for opted-in unmuted followers and batched global notification preferences. Short database pages no longer silently truncate recipients; invalid, repeated, foreign or over-limit results fail closed. Existing daily snapshot winner, target restrictions, score calculation and activation guard preserved. Tests exercise short pages, multiple batches, disabled preferences and invalid responses. No hosted changes. Transactional snapshot-to-delivery retry/deduplication, roster/pay-warning producer implementation and actual delivery remain open; a failure after a snapshot insert can still lose that day's notification.

## Directory integrity audit repair

- Quality derivation now reports membership edges referencing entities absent from the supplied snapshot, duplicate membership tuples, invalid basketball classifications and membership edges with invalid sides. Invalid classifications cannot contribute to current roster coverage or current season links. Strict offline audit blocks on these anomalies; an absent active-snapshot reference is not proof of an orphaned database row. Synthetic regression added to existing CI. No changes to live records or claims of global data cleanup. Actual complete snapshot and reviewed corrections remain required.

## Verification worker storage transport ceiling

- Worker project-bound transport now rejects over-limit or malformed Content-Length on object GET responses and caps actual streamed decoded bytes at 50 MiB before the SDK can buffer media. The existing reservation declared-size, digest, validator, scanner and immutable finalization checks remain unchanged. Tests cover absent/underreported length, chunk overflow, exact bound and real worker transport dispatch. Approved scanner and validator images, actual storage behavior and processing acceptance are still required; no worker execution against hosted resources.

## Player Market HTTP authorization and native roster completeness

- Player Market's held HTTP gateway now checks exact verified token, confirmed identity, canonical active session/MFA/non-OAuth contract, adult and normal profile before the dispatcher; repeats authorization immediately before the call and refuses changed owner or role. Exact JSON media type required. Existing hard database hold and invoker boundary remain intact. No new execution role, table grant, SQL or hosted activation; actual database authorization is still outstanding. Added source contract regression.
- Native roster opportunity responses now distinguish incomplete/rejected records from a genuinely empty verified result; invalid identifiers, duplicates, wrong-team rows, malformed or expired listings are excluded and the user sees an incomplete-response message. Added regression fixtures. Existing career opt-in and roster holds preserved.

## Atomic Trust Score history and notification repair (review only)

- Read-only hosted catalog reconfirmed production ledger 222, test ledger 53, both production snapshot relations, watchlist and notification schemas, missing roster table, no group realtime publication, and no authenticated Market dispatcher execution or quota helper. Added a separate service-only SECURITY INVOKER atomic history candidate and a default-off server RPC mode shared by both existing producers. One transaction inserts the UTC daily snapshot and all opted-in unmuted recipients’ notices; any insert failure rolls back the snapshot, allowing a genuine retry. Same-day duplicate calls return success without additional notices. No women's alert target or new notification category. Existing history gate remains required, no fallback from failed atomic RPC, no hosted SQL or flags changed. Isolated fixture covers failed notification insert rollback/retry, opt-outs, first snapshot, same-day replay, monthly women’s history and execute denial. Fresh CI and independent actual-schema/concurrency/privilege acceptance remain required; external push delivery and previously lost notices are not addressed.

## Verification Center submission and saved-status recovery

- Added synchronous mutual exclusion for verification and identity operations, exact caller-token profile/status reads, a separate provider timeout (so provider outages cannot cancel the saved-status query), and a fresh session check before private document upload. Professional request submission checks existing pending/approved status before writing, then independently reads the saved state even after an ambiguous write response. Unconfirmed writes require a reload rather than a blind retry; no optimistic pending state. Existing browser fixture now submits twice synchronously, simulates an error response after commit, and requires one write plus confirmed pending readback. No new storage permissions, hosted changes or activation. Storage-side scanning/orphan cleanup and actual account/device acceptance remain outstanding.

## Consolidated verification regression reconciliation

- Preserved concurrent Verification Center duplicate-submit locks, provider-specific timeout, owner-bound status readback and ambiguous-write recovery. Updated stale cross-platform static contract assertions to check the new independent AbortController, cancellation cleanup, exact bearer and confirmed saved status, and both synchronous locks. All revised source assertions were checked against the candidate text before committing; fresh full CI still required.

## Community and verification worker completion increment

- Both web and native HoopGroups now require explicit verified public space/channel classification before raw realtime subscription. Older schema/disabled private-access mode retains caller-bound polling instead of assuming public visibility. Private channel transport/publication acceptance remains held. Shared blocked-account reads traverse stable-key pages until an empty result, preserve the exact initiating bearer, reject malformed/duplicate/over-limit responses and retain existing final session revalidation. Tests cover short server caps and the subscription hold.
- Verification worker now caps all RPC, metadata and error response streams at 1 MiB, retaining the 50 MiB limit only for successful object GETs. The worker remains held and independently approved validation/screening images and actual hosted acceptance are required. No schema writes, flags or new dependencies. Existing privacy and release gates unchanged.

## Historical reconciliation and current directory evidence

- PR #1294 core identity route, native status screen and session regression are byte-identical in the current consolidated baseline. #1295's absent-table Travel candidate is stale (the production table exists); do not replay it. #1150's main freshness, licensed competition and schedule work is already integrated; its old cron setup remains a separate held scheduler decision. #288 club roster entries/disputes and #287 club-manager alerts are distinct missing historical work, not the roster-opportunity board or Watchlist. Read-only catalog confirms those legacy relations are absent. Do not import the old timestamped migrations: #288 exposes raw roster/audit columns and lacks canonical session/MFA, consent, retention and current evidence requirements. A reviewed replacement requires current-schema acceptance; no claim of verified player roster delivery or club-manager alert delivery.
- Production aggregate-only checkpoint (2026-12-04, 222 migration versions): canonical active teams 1,771 men's and 633 women's, leagues 132 men's and 12 women's; unlinked 326 men's plus 422 women's. Separate legacy women's directory 227 active teams/43 leagues, not additive. Of 748 unlinked teams, 10 have active membership rows, 6 have one distinct active membership league and 4 have multiple. None met the conservative single active dated row, matching league season and side check. 293 normalized same-name/country/side groups (622 active canonical records) are review leads, not proven duplicates. No affiliations or records changed. New offline coverage matching flags a canonical club reused across expected roster identities, including alias collisions, instead of allowing falsely complete coverage; regression cases added. Strict audit already rejects ambiguous coverage. Existing source/rights approval and complete snapshot requirements preserved.

## Player Market bounded HTTP gateway

- The actual production catalog continues to deny authenticated execution on the public invoker and all 23 private helper functions. Keep the hard database/client holds and do not directly grant the dispatcher or introduce privileged transport. Added a server-only request parser with fatal UTF-8 decoding, actual 16 KiB streamed byte bound, header validation, cancellation and an end-to-end 14-second deadline. Caller-token Auth and RPC transport are now restricted to the configured project origin, reject redirects, and enforce a 512 KiB streamed decoded response ceiling for all database/provider responses before SDK buffering. No automatic mutation retry. Added stream and transport regression cases to existing Player Market suite. Actual-schema authorization, durable abuse controls, provider approval, runtime acceptance and fresh CI remain required.
