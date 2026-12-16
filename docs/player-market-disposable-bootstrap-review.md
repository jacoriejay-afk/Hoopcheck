# Player Market signed isolation: bootstrap review (HOLD)

Source reviewed: HoopCheck main `8804188492f35b15c975fcb06428633e7a00cfba`. This is a dependency and acceptance manifest, not schema or activation approval.

## Required input

Obtain one approved, freshly generated **schema-only** dump/catalog from the effective production baseline and a separate ordered migration-version receipt, captured together. Stamp PostgreSQL server version, exact source commit, capture time, checksums, and reviewed source target identity. Restore no table data, auth users/sessions/identities, provider configuration, storage objects, secrets, or business records. The available Dec 10 export predates the approved SB-1 correction; the Dec 14 ZIP is empty. Neither is an acceptable baseline. The current hosted HoopCheck-PR17-Test lacks both the market schema and public executor, and is not the local target for the signed probe.

Capture all of the private schema (root receipt found 12 forced-RLS tables), including precise role attributes/membership, grants to and from the executor, function ownership/options/search_path/ACL, policies, triggers, table and column ACLs, defaults, constraints, FK targets, indexes and any owned sequences. Include the exact public executor and only the recursive dependency closure needed outside the market:

* Public: `profiles`, `teams`, `user_blocks`, `account_deletion_requests`, and `confirm_active_account_session()` (including its private helpers and session/erasure data-model dependencies). Include membership bootstrap and MFA when testing HTTP/Expo application layers; reproduce their exact contracts and policies rather than granting stubs.
* Managed auth / internal: compatible Supabase Auth, `auth.uid()`, JWT extraction, auth session and user structures and canonical `hoopcheck_security.mfa_satisfied()` including underlying dependencies. Generate keys/identities anew on the disposable stack; do not restore managed secrets or run live Auth provisioning. Retain compatibility with the canonical PostgREST pre-request hook used by the signed probe.
* Data API: expose the existing public executor only with its existing authenticated grant. Preserve the restricted NOLOGIN/NOINHERIT/NOBYPASSRLS executor owner, private-schema isolation and direct private object denial. Capture role memberships and effective ACL including PUBLIC. Do not use old adapter SQL that adds general authenticated grants or recreates withdrawn shared-table policies.
* Review immutable catalog diffs of `job_visible`, `jobs`, `recruiter_authorized`, `recruiter_eligible`, `recruiter_publishable`, `recruiter_for`, `recruiter_teams`, and the opportunity/authorization SELECT policies against the current v3.3/SB-1 receipt. Historical snapshot hashes in both round-trip packages attest to older pre-images and are intentionally trigger guards, not current deployment hashes. Never rewrite them or replay those packages to make a current restore pass.

Do not ship the selected subset until its reference closure is proven by clean restore plus function execution. PostgreSQL catalog dependency traversal alone is insufficient for names resolved inside PL/pgSQL or dynamic SQL. Compare the actual installed bodies/transitive tables and functions and exercise them. An exact complete schema-only restore respecting managed platform boundaries is safer than treating a prefix-based export as complete. Restore into a new private local stack without any production connectivity; never redirect failures to production. Generate only synthetic profiles, role/age/consent metadata, teams, authorization/opt-in, vacancy and moderation records. Quota configuration and allowed action keys must be separately reviewed; use fixture-owned quotas only, not copied counters.

## Signed evidence and versioning

The repository runs only `node scripts/player-market-signed-http-probe.mjs --self-test` in CI. No tracked Player Market Auth/PostgREST environment launcher was found. Docker/Podman and native PostgreSQL are not on the current execution computer. Native supervised binaries or an existing authorized disposable CI runner could host the stack, but are unverified; PGlite is suitable for the SQL fixtures only, not a GoTrue/PostgREST substitute. Do not invent identity tokens or weaken the probe.

Use the checked-in script against its fixed Auth and PostgREST loopback ports (54917, 54918). Create four distinct synthetic users: enrolled player with genuine AAL1 and AAL2 sessions, authorized recruiter, Fan, and revoked actor. Stage one valid visible approved job and its exact team. Check successful authorized player/recruiter reads; denied unauthenticated, Fan, AAL1 for enrolled player, database-revoked session, role crossover and malformed requests. Then via isolated website/Expo with both relevant feature gates scoped only to the test targets, verify approved versus hidden postings, apply with consent, readback/duplicate prevention and withdrawal, and recruiter applicant visibility. Verify freeze, bilateral block, expired authorization, opt-out, quota failure, and no private data access. A SQL test with synthetic settings is not signed HTTP; signed read acceptance is not mutation/device acceptance.

## Proven so far

On this source commit, 35 focused Node tests, the offline probe self-test, and two empty disposable PGlite fixture chains passed (operations includes synthetic session/MFA helper checks). No signed HTTP, hosted setup, public activation, or real account work has occurred in this lane. Keep the client flags off until isolated acceptance.

## Private client routing

The exact build may exercise the market only after the disposable baseline
exists and the deployment is protected. The private browser path uses the same
origin as the approved HoopCheck sandbox Preview. A native acceptance client
must pair that Preview with HoopCheck-PR17-Test and use its own test session.
A missing, production, or misconfigured Preview origin does not fall back to
the production market API. Neither the database nor a client flag replaces
signed membership, MFA, and role checks.

Only on the protected Preview, configure `PLAYER_MARKET_PRIVATE_QA=true`,
`PLAYER_MARKET_ENABLED=true`, and
`NEXT_PUBLIC_HOOPCHECK_PLAYER_MARKET_QA=true` after isolated schema acceptance.
For a separately authorized acceptance client, configure
`EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_QA=true` and the exact protected Preview
origin in `EXPO_PUBLIC_HOOPCHECK_API_URL`. No bypass credentials belong in an
Expo variable or client. If the protected URL rejects native transport, leave
the test pending and use an approved isolated signed runner instead.

Verify browser and native role outcomes with synthetic users on the same
baseline: player can list an approved vacancy, apply with consent, and withdraw
with persisted readback; authorized recruiter sees the correct club and
eligible applicants; fans, revoked sessions, missing MFA, and unrelated
recruiters are denied. Confirm neither browser nor native can send the
isolated test user's credentials to production. Record web and native evidence
separately. No environment flags have been set by this change. Public client
holds stay in place and this branch does not authorize any signed release.
