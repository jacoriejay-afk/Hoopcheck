# Build 20 — implementation readiness and handoff

Source inventory checked against `909d718775a6e372e8518eedb0d5e30d6b4a5196` (PR #1302). This is a development handoff, NOT acceptance or permission to deploy. Existing source, review-only SQL, fixtures and runbooks are inputs; their presence does not prove successful execution. Preserve installed Build 19, canonical migration history, current membership prices, role/tier gates, moderation, privacy and design. No hosted writes, feature flag activation, paid build or production deploy under this handoff.

## Order of execution

1. Repair failures on the exact current consolidated head; verify all applicable CI and review threads. Compare the current main and candidate, preserve concurrent changes and do not merge historical drafts just because they remain open.
2. Inventory actual-schema delta on a fresh verified disposable PostgreSQL restore. Record the current production migration ledger through read-only inspection rather than treating a historical count as current. Reconcile prerequisites forward-only; never replay old mixed migrations or use the 53-version stale test project as actual-schema acceptance.
3. Perform the following eight workstreams, independently record implementation and acceptance, and preserve holds where an external dependency is absent. Reuse the existing runners and tests; repeat earlier acceptance only if affected by the delta. Do not apply files under supabase/candidates to a hosted database.
4. Obtain real provider and rights evidence, including approved video screening images, venue attestation issuer, licensed live score/reel source and push/billing sandbox credentials. Never substitute fixtures for real functionality, publish private material, print credentials, or approve unverified provider data.
5. Reconcile every release gate in the existing operations runbook and release-evidence checker. A source merge is not a feature activation; production changes and signed builds require the separate approved rollout sequence.

## Workstream contracts

### 1. Player Market authorization

**Existing inputs (verified present):** `docs/player-market-session-mfa-acceptance.md`, `supabase/candidates/player_market_dispatch_boundary_forward_review_only.sql`, `supabase/candidates/player_market_dispatch_quota_forward_review_only.sql`, `supabase/candidates/player_market_transactional_quota_review_only.sql`, `supabase/tests/player_market_session_mfa_isolated.sql`, `scripts/test-player-market-api.mjs`, `app/api/player-market/route.ts`.

**Implementation:** Inventory actual dispatcher and private operation owners, grants, policy and canonical deletion/session dependencies; design the least-privilege non-login execution boundary, explicit per-operation authorization and transaction-safe quotas. Do not grant the current invoker directly, use service-role transport or bypass forced RLS.

**Acceptance:** Disposable actual-schema authenticated player and canonical recruiter roles; deny guest/fan, forged identities, expired/revoked/foreign sessions, unsatisfied MFA, cross-owner access and deleted/frozen accounts. Verify quota concurrency, rollback, consent withdrawal, recruitment approval and all eight tables’ privacy lifecycle. Keep API hold until review.

**State:** PACKAGE READY FOR OWNER AUTHORIZATION — the least-privilege adapter and decision brief are produced and rehearsed; the production change is NOT applied and the HTTP route still hard-holds. A pre-activation blocker (recruiter-profile visibility trigger) is recorded in the brief and must be resolved before application.

**Stage 2 evidence (2026-12-04) — isolated actual-schema rehearsal:** Disposable pinned Postgres container, production baseline restored from the 2026-12-04 dump; adapter `supabase/candidates/player_market_adapter_forward_review_only.sql` (614 lines) applied inside the container only. Drivers: driver-1 41/44 (the 3 non-passes are test-ordering artifacts, each proven by driver-2), driver-2 4/4, driver-3 2/2 (quota concurrency and UTC-day rollover). Denials proven (guest, fan, forged identity, expired/revoked/foreign session, unsatisfied MFA, cross-owner, deleted/frozen); satisfied MFA succeeds; bilateral blocks, quota exhaustion, rollback, and consent withdrawal proven. Brief: `docs/player-market-production-authorization-brief.md`. Production application awaits separate owner authorization.

### 2. HoopGroups realtime and private communities

**Existing inputs (verified present):** `docs/hoopgroups-actual-private-acceptance.md`, `scripts/run-hoopgroups-private-actual-schema-acceptance.sh`, `supabase/tests/hoopgroups_private_access_actual_schema.sql`, `supabase/tests/hoopgroups_read_reply_actual_schema.sql`, `apps/mobile/scripts/hoopgroups-realtime.test.mjs`, `apps/mobile/components/HoopGroupsChannels.tsx`, `app/hoopgroups/page.tsx`.

**Implementation:** Reconcile current schema versus legacy candidate, verify each membership policy before introducing publication or a private-channel transport; keep private groups on caller-scoped polling unless a private realtime design passes acceptance. Existing public-channel socket lifecycle and fallback already implemented.

**Acceptance:** Two members, guest, blocked/former member and group owner; posts, replies, pages, read markers, role changes, reconnect, foreground and cross-channel isolation; no unauthorized payload or DELETE leakage. Real group alerts and signed-device parity.

**State:** POLLING VERIFIED; REALTIME PACKAGE READY FOR OWNER AUTHORIZATION — the group-feed poll works without realtime on both surfaces and is tested; the realtime publication candidate and decision brief are produced; NOT applied to production.

**Stage 2 evidence (2026-12-04) — code + test and isolated rehearsal:** Mobile `apps/mobile/components/HoopGroupsChannels.tsx` polls `loadPosts()` every 25 s; web `app/hoopgroups/page.tsx` polls `readMessages()` every 15 s; both clear the timer on cleanup and resume on foreground/visibility. HoopGroups native tests: exit 0, 29 pass, 0 fail (including `hoopgroups-realtime.test.mjs`). Realtime candidate `supabase/candidates/hoopgroups_realtime_publication_forward_review_only.sql` (92 lines) adds the eight `hoop_group_*` tables to `supabase_realtime` (currently none are published); validated in the disposable rehearsal container (first apply adds all eight, verification passes; re-apply idempotent, verification passes). Brief: `docs/hoopgroups-realtime-authorization-brief.md`. Production application awaits separate owner authorization; the client also requires `HOOPGROUPS_REALTIME_ENABLED` to be "true".

### 3. Team HQ verified roster openings and career research

**Existing inputs (verified present):** `docs/roster-research-activation-readiness.md`, `supabase/candidates/team_roster_spots_forward_review_only.sql`, `supabase/tests/team_roster_spots_forward_isolated.sql`, `apps/mobile/scripts/team-roster.test.mjs`.

**Implementation:** Reconcile candidate with actual active teams, claims, role and session prerequisites. Distinguish club-published openings from verified current team roster. Require source and rights evidence for each roster affiliation; never infer current roster from career history.

**Acceptance:** Approved claim owner publishes/closes; nonowner, guest, blocked, inactive team and expired listing fail; no creator identifier disclosure. Validate women’s and men’s coverage, privacy lifecycle, rollback and signed-device owner/read paths.

**State:** OPEN — neither actual implementation completion nor runtime acceptance is asserted by this inventory.

### 4. Verification Video secure processing

**Existing inputs (verified present):** `docs/build19-verification-video-review.md`, `scripts/run-verification-video-worker.mjs`, `scripts/run-verification-video-worker.test.mjs`, `scripts/test-native2-verification-video-validation.mjs`, `apps/mobile/scripts/verification-video-submission.test.mjs`.

**Implementation:** Inventory actual private staging/final buckets, linked reservation/finalization/reviewer/audit objects. Provision independently approved and distinct digest-pinned validator and safety scanner images on authorized isolated worker; no network or raw unreviewed publication. Complete any gaps in worker execution, moderation/finalization and reviewer UI against this contract.

**Acceptance:** Actual valid, malformed, oversized, misleading MIME, unsafe and duplicate media; expired reservation and changed account/request; deny moderator/nonowner/self-review. Verify consent, immutable content, failed cleanup, abandoned uploads after token expiry, retention and admin-only review with short-lived private attachment.

**State:** OPEN — neither actual implementation completion nor runtime acceptance is asserted by this inventory.

### 5. Advanced Watchlist and Trust Score notifications

**Existing inputs (verified present):** `docs/build17-watchlist-baseline.md`, `docs/trust-score-watchlist-reconciliation.md`, `lib/watchlist-baseline.ts`, `components/WatchButton.tsx`, `scripts/test-watchlist-baseline.mjs`, `supabase/candidates/trust_score_watchlist_reconciliation_review_only.sql`, `supabase/tests/trust_score_watchlist_reconciliation_fixture.sql`.

**Implementation:** Read the current notification producer contracts and all four existing advanced columns. Define mute precedence and notification eligibility before extending preferences; preserve current baseline notify aggregate and all existing selections. Wire explicit opt-in roster/pay alert controls only for accepted sources; no notification for unverified pay or roster evidence.

**Acceptance:** Default off, one preference changed at a time, mute/unmute and unfollow behavior, concurrent compare-and-set conflict, wrong owner and old-schema fallback, no duplicate events, correct recipient/target and actual delivery. Validate opted-in Trust Score history and snapshot integrity.

**State:** OPEN — neither actual implementation completion nor runtime acceptance is asserted by this inventory.

### 6. Arena attendance and attestation

**Existing inputs (verified present):** `supabase/candidates/native2_arena_checkin_review_only.sql`, `supabase/candidates/native2_arena_attestation_review_only.sql`, `app/api/native2/arena-checkin/route.ts`, `app/api/native2/arena-checkin-review/route.ts`, `apps/mobile/scripts/arena-checkin.test.mjs`.

**Implementation:** Reconcile current attendance schema and review boundary. Obtain independently verified venue/event mappings, approved attestation issuer and evidence contract. Never let ordinary clients or service API create trusted evidence, or fabricate location/check-in.

**Acceptance:** Owner consent and supported event/venue, wrong game/venue, unknown issuer, expired/replayed proof, unauthorized reviewer, concurrent review and no attendance disclosure. Verify actual signed-device submission and rollback before switching on.

**State:** OPEN — neither actual implementation completion nor runtime acceptance is asserted by this inventory.

### 7. Global basketball directory quality

**Existing inputs (verified present):** `scripts/audit-directory-quality.mjs`, `scripts/directory-import-preflight.mjs`, `scripts/directory-duplicate-pair-plan.mjs`, `scripts/directory-roster-dry-run.mjs`, `scripts/test-directory-reconciliation.mjs`, `scripts/test-directory-duplicate-pair-plan.mjs`.

**Implementation:** Acquire a fresh complete sanitized directory-only snapshot and licensed authoritative competition/team/season sources, including women’s basketball. Run offline quality and dry-run planners; review each duplicate survivor with canonical IDs, references, unique conflicts and rights evidence. Preserve historical club identity, reviews, career stops, team claims and follow links; no blind merges, deletes or inferred rosters.

**Acceptance:** Compare before/after active league/team membership coverage, missing/unlinked teams, wrong-side affiliations, ambiguous identities and logo rights. Stage reviewed forward-only changes with reference counts, redirects and rollback. Re-run strict audit on the resulting snapshot; do not certify unverified competitions.

**State:** AUDIT COMPLETE (READ-ONLY PRODUCTION AUDIT) — strict directory audit run against the freshest production data; report and one forward-only fix candidate staged; the remaining defects are NOT staged and need licensed authoritative sources.

**Stage 2 evidence (2026-12-04) — read-only production audit:** Fresh production schema and directory data from the 2026-12-04 CLI dump, loaded into a disposable container; strict audit (`scripts/audit-directory-quality.mjs --strict`) on the active canonical snapshot (144 leagues, 2404 teams, 247 memberships). Findings: 748 unlinked teams (31%), 38 active memberships referencing inactive teams, 321 duplicate team-name groups, 2 duplicate leagues, 15 leagues with no season, 144 leagues / 2388 teams with no logo, 19 reviewed competitions absent, 7 roster discrepancies; 0 wrong-side affiliations. Women's parity: 41 of 43 active `womens_leagues` have no canonical match and 0 active women's teams hold an active membership. Staged (review-only, NOT applied): `supabase/candidates/directory_inactive_team_memberships_forward_review_only.sql` (deactivates exactly the 38 memberships; validated in a rolled-back rehearsal transaction, 38 -> 0). Not staged: unlinked teams, duplicates, missing seasons/logos, absent competitions, roster discrepancies, women's catalog split (each needs licensed authoritative sources or identity resolution, not inference). Report: `docs/build20-directory-audit-20261204.md`.

### 8. Performance, reliability and full release parity

**Existing inputs (verified present):** `docs/STEP4-OPERATIONS-RUNBOOK.md`, `scripts/step4-local-smoke.mjs`, `scripts/step4b-local-burst.mjs`, `scripts/step4-release-evidence.mjs`, `apps/mobile/scripts/build12-reels-performance.test.mjs`, `apps/mobile/scripts/search-history.test.mjs`, `.github/workflows/mobile-check.yml`, `.github/workflows/ci.yml`.

**Implementation:** Measure cold launch, navigation, search, long lists, uploads, playback, reconnect and memory on baseline and candidate. Reuse existing caches, request cancellation, list virtualization and motion system; optimize measured bottlenecks without weakening authorization or loading states. Complete role-specific navigation and accessibility audits.

**Acceptance:** Bounded loopback smoke/burst, actual signed-device fresh/upgrade tests, offline/recovery, reduced motion, screen reader/text sizing, membership and account switching. Record measured baseline/candidate results; no invented speed metrics and no load against production.

**State:** OPEN — neither actual implementation completion nor runtime acceptance is asserted by this inventory.

## Remaining cross-feature acceptance

Use the existing Build 20 functional backlog for HoopFeed posting/replies/media/reporting, HoopChat requests/delivery/push/read markers, HoopReels curated playback/creation and rights, Travel Mode opt-out, Highlight Camera export, Passport share and cleanup, memberships, live games and onboarding. Verify all Player, Fan, Coach, Agent/Scout, Team Manager and Ambassador HQ routes and membership boundaries, including women’s parity and role changes. Include search-history individual removal, clear-all, storage failure, account switching, old shared history cleanup and relaunch on web/native. Verify Apple sign-in, account deletion/export and legal disclosures; no destructive cleanup until independently approved.

## Evidence and completion rule

For every workstream record exact candidate SHA, input baseline checksum and versions if applicable, environment and role/tier, expected/observed results, failure or blocked dependency, review reference and rollback/cleanup outcome. Keep credentials, raw user data, signed URLs and personal evidence out of repository logs. Follow `docs/STEP4-OPERATIONS-RUNBOOK.md` and its existing `scripts/step4-release-evidence.mjs` gate rather than introducing another conflicting release authority. The eight workstreams remain OPEN until reviewed evidence is available. Do not mark a mock test, a source file, a CI pass or an empty data result as real acceptance. Keep default-off feature holds in place until the approved prerequisite and activation process is complete.
