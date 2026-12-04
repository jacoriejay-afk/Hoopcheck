# Consolidated feature acceptance — 2026-12-04

Baseline main: ab3a6d80310d790269118952c603da912f1e448e. Website remodel PR #1299 merged; production deployment dpl_G8fxwT8bgfL5TCwcYsaBUqqnLhkR READY, hoopcheck.online alias confirmed. Production migration ledger count 222. Catalog inspection only, no user records, secrets, production writes, configuration changes, paid resources or builds. Catalog existence is not functional acceptance.

## Manual Travel Mode — candidate

Production table public.native2_travel_preferences has user_id uuid primary key referencing profiles (ON DELETE CASCADE), enabled boolean, nullable country_code text, selection_mode text and updated_at timestamptz. CHECK requires manual mode and uppercase two-letter country when enabled, NULL when disabled. Owner-only authenticated ALL policy requires nonanonymous authenticated JWT, no OAuth client_id, active account session and MFA satisfaction, on both USING and WITH CHECK; authenticated SELECT/INSERT/UPDATE/DELETE and no anon grants were observed. Existing native transport uses an exact bearer, owner-scoped select/upsert, verifies response owner and confirmed values, and clears country when disabled. No GPS requested or history retained by this flow.

Replace the hard-coded travel hold with exact EXPO_PUBLIC_HOOPCHECK_MANUAL_TRAVEL_ENABLED=true for a separately approved signed acceptance build only. Unset/false/1/TRUE/whitespace remain off. The other native2 gates remain default-off, with separate exact opt-ins carried forward from #1300; actual acceptance is still required. Do not set this variable in production or build without approval.

Required runtime acceptance: two disposable authorized accounts, genuine JWT with MFA where required, no-session and anonymous denial, other-account read/write denial, revoked-session denial, valid country save and readback, disable clears saved country, signed app account switch and reconnect, directory discovery for both men's/women's teams/leagues, and no location permission. Record evidence without copying tokens or personal data. Do not use owner production data for destructive tests.

## Other activation blockers

- Arena: all five native2 arena tables and request/review RPCs present. Verified zero game-to-venue mappings. Real trusted mappings and issuer attestation acceptance are mandatory, no invented venue IDs, automatic approval or chat entitlement changes.
- Highlight Camera: private native2-highlights bucket exists. Native branded renderer files exist on iOS/Android; actual signed capture, output watermark/end-card inspection, audio, rotation, file size, cache cleanup and share remain required. No unbranded export.
- Verification Video: private native2-verification-staging (50 MiB) and native2-verification-videos buckets exist; reserve, claim, finalize, finish, reconcile and cleanup functions exist. Confirm a real isolated validator worker and queue execution, secure storage, consent, authorized review and erasure before any native/server activation. Never accept an upload as verified video.
- Player Market: public player_market_execute(jsonb) is SECURITY INVOKER; anon, authenticated and service_role lack EXECUTE. Current HTTP route uses authenticated JWT and hard MARKET_DATABASE_ACCEPTED=false; navigation is hard-held. Review a forward-only least-privilege execution adapter with genuine role/MFA, quota, cross-owner and deletion tests. Do not fix by indiscriminate grants or service-role substitution.
- HoopGroups: existing production group tables and private visibility/reply columns and read receipt table exist; no hoop_group_* tables in supabase_realtime publication. Verify signed group access, membership transitions, moderation, read/reply and directory acceptance; polling must work before any realtime approval. No blind publication changes or flag flips.
- HoopReels: production private HoopFeed video storage exists; curated server catalog and client gates remain separately controlled. Actual provider configuration, signed HLS playback, moderation and expiry tests required.
- Trust Score and Watchlist: snapshot/watchlist tables present; worker/provider, retention, deduplication, notification preference and signed-client checks still required.
- Core Feed/Chat/Live Games/notifications: tables exist but real account/device flows not independently confirmed. Use one role/tier acceptance matrix; test physical devices before next release. Existing Build 19 is not changed by this PR.

Release decision: HOLD for feature activation; continue one consolidated candidate. Existing website production and prior security acceptance preserved. No paid builds, store submissions, runtime flags, migrations or hosted changes performed. Exact-head CI required.

## Combined Build 20 source integration
Pinned #1300 head 1fc134a754bbcc0a46a1b999f38cf04288046f5e (45 changed files) and #1301 head 9c198f0c69158771e62836fd674eb1272ae9f1a7 (26 scoped mobile/verification files). All scoped changes carried forward, with shared app.json including notifications plugin and fingerprint-compatible updates. #1300's gate names and regression tests supersede the isolated Travel Mode flag. No old website blobs from #1301 imported. Preserve PR #1299 production website exactly. The OTA browser suite runs on this consolidated branch. Both Vercel configurations hold this branch. Source branches remain untouched. Source integration is not signed or provider acceptance; do not merge or activate until combined exact-head checks and release requirements pass. No paid build or update publication.

## Feature-by-feature release acceptance

Source reviewed at the combined Build 20 baseline `ce0c5cfaf10b43c3df22003e2c88cbea5757acbd`. The production migration ledger was refreshed read-only and still contains 222 versions, ending at `20261203190748`. The accessible PR17 test project has 53 versions. It cannot validate the current combined schema. The production catalog checks below used policy, permission and object metadata, plus the Arena venue mapping count.

| Feature | Evidence on the consolidated branch | Remaining functional acceptance |
| --- | --- | --- |
| Travel Mode | Manual country preference, owner/token fences, clear-on-disable and country-specific directory. Production has an authenticated owner policy with active session and MFA enforcement. | Signed account save, reconnect, opt-out and directory journey. Verify session revocation, anonymous and cross-account denial. Verify browser coverage for the native settings journey. |
| Player Market | Client and HTTP contract fixtures pass. Production dispatcher denies EXECUTE to anonymous, authenticated and service roles. | Design and independently review a least-privilege executor. Verify caller roles, MFA, quotas, ownership, deletion and authorized outcomes on a current disposable baseline before activation. |
| HoopGroups and private channels | Native and web have caller-verified polling. Production publishes no group tables to Supabase Realtime. | Verify private membership, invitation, revocation, blocks, moderation, messages and read state with real sessions. Test Realtime access and delete-event isolation before changing publication. |
| HoopChat and messaging | Messaging and notification routes are present, with caller-scope and lifecycle fixtures. | Verify real delivery, requests, replies, unread and read state, block/revocation, account switch and push across web and signed mobile clients. |
| HoopFeed, camera and media posting | Feed and capture routes are included in the combined branch. | Exercise real posts, replies, editing, capture, upload, moderation, expiry, abuse reporting and block filtering on signed accounts and physical devices. |
| HoopReels playback and publication | Curated native reader has an independent exact opt-in and a separately held server catalog. Publication is held. | Verify provider configuration, content rights, signed HLS playback, expiry, moderation and blocked accounts. Exercise real publication and removal before making creation available. |
| Branded Highlight Camera | Android and iOS renderer sources and independent opt-ins exist. Production highlight storage is private. | Verify signed capture and on-device branded exports with audio, rotation, watermark, end card, cleanup, sharing and permissions. |
| Verification Video processing | Production has private staging and final storage, a service-only claim RPC, finalization and reconciliation. The branch has a one-shot worker. Its Supabase transport is bounded to the configured project, refuses redirects and applies a deadline to each request. | Provision approved local validator and safety images on an isolated worker. Verify the real queue, consent, digest-bound clearance, reviewer authorization, expiration, recovery and erasure before activation. |
| Career Passport | Private claim and history transport is included, with role, account and token fences. | Verify real owner/nonowner access, pending claim lifecycle, historical data and signed PDF preview/share. Check web/native coverage. |
| Arena Check-in | Production has five Arena tables and zero game-to-venue mappings. Native preflight and protected submission paths are present. | Supply trusted venue mappings and approved attestation issuer, then verify real signed submission, review, retention and game-chat permission boundaries. |
| Live Games and game chat | Mobile listings carry provider and freshness fields. | Verify licensed live schedule and scores, freshness, stale/offline states, game chat access windows, moderation and read state on real accounts. |
| Monthly Trust Score | Legacy and monthly snapshot tables exist. Monthly and history fixture tests pass with independent gates. | Verify UTC-month comparisons, real eligible-account output, retention and one notification per qualifying change. |
| Watchlist | Production contains the four advanced watchlist columns. Fixtures cover old schemas, explicit opt-in and preservation of existing preferences. | Confirm real authenticated writes, muted delivery, Trust Score, roster and pay alerts, and parity across clients. |
| Push notifications | Native Expo config and Android opt-in channel setup are included. | Verify actual permission, registration, delivery and tap routing on signed devices, including account switch, revocation and notification preferences. |
| Team rosters and role-specific HQs | Roster history is independently held and current roster opportunities have a forward-only review candidate. | Verify the authoritative roster source, role-scoped access and actual journeys for Player, Fan, Coach, Agent/Scout, Manager, Owner, Ambassador and Creator. |
| Web and native parity | One combined branch carries the recovered contracts and redesigned native navigation. | Validate the same supported role and membership tier journeys on the web and signed iOS/Android, and document any intentionally platform-specific behavior. |

Local acceptance covered web and mobile type checks, theme surface and contrast audits, 759 native tests, 60 Native2 security tests, and 39 Player Market, Watchlist and Trust Score tests. Seven React Native Web browser suites exercised fixture-backed navigation, feed, discovery, Live Games, groups, profile editing and membership. The membership journey covered player and fan roles in light and dark themes, including the verified tier heading, restore safeguards, legal navigation and private-workspace denials. These runs used isolated fixtures rather than live provider or signed-device sessions.

Build 20 remains the single source candidate. Production activation and merge require the applicable checks on the final head, independent review and the runtime evidence above. A signed candidate, provider activation and any paid build or store submission remain separate approvals.


## Historical feature recovery — Account, My Court and native HoopGroups

Source-only repairs through `85f4f9ff7e86bffac21133bdfc24f6bd7aebd566`:
- Account now exposes Verification Center for players/coaches, HoopGroups with explicit availability wording, Settings, and independently gated Travel Mode and player Highlight Camera routes. No new authorization grant.
- My Court supports role-scoped Verification and player Pre-Sign Check shortcuts; existing defaults, four-shortcut cap and feature gates retained.
- Native HoopGroups no longer compares singular account roles against plural categories; it uses the existing shared web discovery mapping. Restored the role-recommended filter using viewer-visible rows, excluding owned/joined groups and preserving the existing caller-scoped recommended directory RPC mode.
- Added source and behavior regression fixtures for navigation, role constraints, recommendation ordering and exclusions. Exact-head CI and signed-device acceptance remain required.

Do not treat these repairs as provider, group-channel, Realtime or feature activation acceptance. The remaining blockers in the above feature-by-feature matrix are still open. No production settings, migration, paid build, OTA publication or store submission changed.


## Player Market forward dispatcher review

Prepared `supabase/candidates/player_market_dispatch_boundary_forward_review_only.sql` through `acd311d`. It retains SECURITY INVOKER and the existing actor, adds database-side player/recruiter operation restrictions, exact field allowlists, type and bounded-format checks, and rejects invalid consent or opt-out input before dispatch. Existing operations and public wrapper remain unchanged; no grants or RLS policy changes. Added malformed-input, cross-role and privilege-denial checks to the rollback-only synthetic test. This candidate is not a migration and has not been applied to production.

Actual execution is still blocked: a dedicated narrowly scoped role/policy design, transactional quotas, independent review, current actual-baseline JWT/MFA and revocation/ownership tests, deletion/export and rollback evidence are required. Synthetic privileged-owner tests do not prove caller access. Keep both market release holds unchanged. Supabase database-function guidance: https://supabase.com/docs/guides/database/functions .

## HoopGroups page-first UX
Distinct website and native routes /hoopgroups/[slug] with the existing signed-in viewer-visible catalog as the only selection source. Discovery has no implicit selected group, and no channel data read until a group is chosen. Dedicated group identity cover, description, join/leave, canonical share link, channel posts and existing membership-gated moderation, reply, access and owner controls. Group creation leads to its own page. Old query-based invite and alert routes remain supported. No new storage, synthetic membership counts, arbitrary cover URLs, permission changes or flag activation. Unknown/inaccessible slugs show generic unavailable state rather than another group. Native sign-in preserves validated group paths. iOS universal link expansion intentionally held until the new signed build supports the route; existing Build 19 is unchanged. Full CI and two-account group lifecycle acceptance remain mandatory.

## Group page recovery and private access
Verified production catalog only: hoop_group_members SELECT is self-only, and the existing hoop_group_member_page wrapper delegates to a private owner-only member_page with bounded pages and redacted private profile names. Preserve the owner roster rather than exposing it to ordinary members; a general member directory needs a separately reviewed privacy-safe projection. Restored directory access to the private creation/invitation panel, separated web transient catalog failures from rollout-disabled messaging, added retry controls, removed the generic web discovery banner on individual pages, and pinned native page state to owner plus validated route hints. No grants, production writes or activation. Previous build failures addressed by #1302 commits through 9b9663df; fresh exact-head tests pending.


## Expanded owner-approved recovery inventory — 2026-12-04

Do not equate merged code, visible placeholders, synthetic fixtures, or a successful compile with a functional feature. Preserve previously approved scope. The following additional explicit holds were identified in source; production environment values have not been independently verified for every flag.

| Feature | Verified source boundary | Required before release |
| --- | --- | --- |
| Player box scores | courtsideFeatures.playerBoxScores=false | Authoritative licensed player/game identifiers and box score coverage; distinguish missing data from zero. No inferred performance statistics. |
| Player achievements | courtsideFeatures.playerAchievements=false | Approved achievement provenance, moderation, visibility, and correction workflow. Never generate unverified awards. |
| Player highlight collection | courtsideFeatures.playerHighlightCollection=false | Authorized media ownership, moderation, private/blocked visibility, playback and deletion; signed device verification. |
| General group member directory | courtsideFeatures.groupMemberDirectory=false | Reviewed privacy-safe member projection, member authorization, blocks and pagination. Do not widen self-only membership SELECT or owner-only member roster. |
| Current team roster | courtsideFeatures.teamRoster=false | Authoritative current-club projection with season and verification provenance; no inference from historical career stops. |
| Historical team roster | teamRosterHistory independently gated; history reads separated from roster opportunity reads | Current baseline and real caller acceptance; historical results must not be labeled current. |
| Roster opportunities | rosterOpportunities remains candidate-only | Reviewed team_roster_spots prerequisite, club authority, expiry, permissions and verified outcome. |
| Career statistics | careerStatistics remains candidate-only | Validate owner/public/connected-peer career history and Passport summary. Actual game averages require authoritative stats, not career stop counts. |
| Android Play billing | Hoopcheck Play native signedSandboxAccepted=false | Signed license-test catalog, localized prices, server verification, acknowledgment, recovery, refund and owner/session isolation. No live purchase or entitlement grant from synthetic evidence. |
| Verified-season reviews | EXPO_PUBLIC_HOOPCHECK_EXACT_SEASON_REVIEWS_ENABLED exact opt-in | Approved verified season source, player eligibility, genuine JWT, correct team/season, duplicate/denial and legacy compatibility. |
| Account export and media | ACCOUNT_EXPORT_FULFILLMENT_ENABLED, ACCOUNT_EXPORT_WORKER_ENABLED, ACCOUNT_EXPORT_MEDIA_ENABLED and independent web/native/media-range gates default false in example config | Validate authorized processing, protected download, expiry, deletion, audit and actual fulfillment. |
| Account deletion | ACCOUNT_DELETION_WORKFLOW_ENABLED and ACCOUNT_DELETION_WORKER_ENABLED default false in example config | Validate request, account freeze, real provider effects, retry/reconciliation, retention and completion; preserve existing user access to deletion instructions. |
| System shortcuts | EXPO_PUBLIC_HOOPCHECK_SYSTEM_LINKS_ENABLED exact opt-in | Signed iOS native links, user preference, safe routing and sign-in recovery; do not mistake optional platform behavior for universal availability. |
| Identity verification | professionalVerification=true is only client discovery | Genuine provider flow, callback, verified state, role visibility, reviewer access and failure recovery. |
| All role HQs | Existing source routes and role gates | End-to-end role/tier matrix for player, fan, coach, agent/scout, team manager, owner, ambassador and creator; verify actual data and permitted mutations. |

Player Market forward dispatcher and configurable quota helper have passed synthetic rollback rehearsal; execution role, actual-baseline JWT, transactional integration/concurrency, approved limits and privacy-reducing operation policy still require review. No production quota defaults, grants or flags changed.

Recovery priority: fix current exact-head CI failures, preserve the existing combined redesign and previous acceptance, batch related fixes to avoid cancelling long-running checks, then close each applicable database and provider prerequisite. Do not claim completion for a held feature. Record exact source, runtime proof or a specific external dependency for every row. New provider costs, migrations, production flag changes, merge, paid signed build and submission remain separate approvals.
