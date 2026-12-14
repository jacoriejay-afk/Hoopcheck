# Player Market — Production Authorization Brief

**Status: NOT APPLIED. This is a review-only decision package. Nothing in
this brief authorizes applying anything to production. A separate, explicit
owner authorization is required before anyone applies the candidate.**

**Date:** 2026-12-04. **Branch:** `fix/consolidated-feature-acceptance-20261204`
(PR #1302). **Workstream:** 1 (Player Market).

## 1. The candidate (exact SQL)

- **File:** `supabase/candidates/player_market_adapter_forward_review_only.sql`
- **Lines:** 614. **SHA-256:**
  `5b01e4f4a3e02f1594030f02743393335e730fd4c9d32181c757e35c7c3bc4c7`
- Verify the checksum before applying; if it differs, do not apply and
  re-review. The file is idempotent / reconciling: re-application is safe
  (`CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`,
  `DROP POLICY IF EXISTS` + `CREATE POLICY`, `INSERT ... ON CONFLICT DO NOTHING`
  for the seeded limits). It contains a verification block that asserts the
  post-apply state and ends with `ADAPTER VERIFICATION PASS`.
- The file does **not** re-apply the underlying Player Market functions
  (`player_market_operations_review_only.sql`, `player_market_recruiter_reads_review_only.sql`,
  `player_market_alerts_review_only.sql`, `player_market_private_foundation.sql`,
  `player_market_session_mfa_review_only.sql`). Those functions already exist in
  production; the adapter only replaces the dispatcher, adds quota, adds the
  RLS policies, and adds the grants. It does **not** create files under
  `supabase/migrations/` and it does **not** change `MARKET_DATABASE_ACCEPTED`
  in `app/api/player-market/route.ts` (the HTTP route still hard-holds; see §7).

## 2. What production change it makes

Production already contains the eight Player Market tables (all RLS enabled
and forced, zero policies, owner-only privileges) and the private functions
(`actor`, `eligible`, `unblocked`, `job_visible`, `recruiter_for`, `discover`,
`jobs`, `apply`, `withdraw`, `save_job`, `save_player`, `draft_job`,
`close_job`, `recruiter_transition`, `recruiter_teams`, `recruiter_jobs`,
`recruiter_applicants`, `my_applications`, `my_alert_preferences`,
`set_alert_preferences`, `my_matching_alerts`, `dismiss_alert`,
`set_availability`, `execute_operation`, plus the public wrapper
`public.player_market_execute`). The dispatcher in production is the
review-only version (plain `CASE` dispatch, no boundary guard, no quota).
The adapter makes exactly these changes:

1. **Replaces** `hoopcheck_player_market.execute_operation(jsonb)` with the
   quota dispatcher: the boundary guard (identity, role, per-op key whitelist,
   field validation) plus a quota reservation, then the `CASE` dispatch.
   This is the `player_market_dispatch_quota_forward_review_only.sql`
   dispatcher, copied verbatim except for the one deliberate deviation in §5.
2. **Creates** the quota tables `operation_quota_limits` and
   `operation_quota_counters` (both RLS enabled and forced) and the helper
   `consume_operation_quota(text)`, and **seeds** the proposed limits (§4).
3. **Creates 31 `pm_*` RLS policies** on the ten Player Market tables — the
   live authorization predicates. Before the adapter there are zero policies
   (default deny); after it, each table has the policies listed in §3.
4. **Creates two narrow read policies on shared tables** (the only changes
   outside `hoopcheck_player_market`):
   - `user_blocks_pm_bilateral_read` on `public.user_blocks` (SELECT for
     `authenticated` where `blocked_id = auth.uid()`). The existing policy
     only permits `blocker_id = auth.uid()`. Without this, `unblocked()`
     cannot see a block placed *against* the viewer, so `discover` would
     leak a blocked player's profile. This makes the block genuinely
     bilateral.
   - `account_deletion_requests_pm_eligibility_read` on
     `public.account_deletion_requests` (SELECT for `authenticated` where
     `status IN ('pending','processing','failed','completed')`). The existing
     policy only permits the caller's own rows. Without this, `eligible()`
     cannot see whether a *target* user has an active deletion request.
5. **Grants to `authenticated` only** (§3). The HTTP route
   (`app/api/player-market/route.ts`) calls PostgREST with the user's JWT, so
   the caller role is `authenticated`; there is no separate database execution
   role for this path. `anon`, `service_role`, and `PUBLIC` remain revoked
   (no `GRANT` to them anywhere in the file).

## 3. Permissions granted (role by role)

| Grantee | Object | Privilege |
|---|---|---|
| `authenticated` | Schema `hoopcheck_player_market` | `USAGE` |
| `authenticated` | `public.player_market_execute(jsonb)` (wrapper) | `EXECUTE` |
| `authenticated` | `hoopcheck_player_market.execute_operation(jsonb)` (dispatcher) | `EXECUTE` |
| `authenticated` | `hoopcheck_player_market.consume_operation_quota(text)` | `EXECUTE` |
| `authenticated` | `actor()`, `eligible(uuid, text[])`, `unblocked(uuid, uuid)`, `job_visible(uuid, uuid)`, `recruiter_for(uuid)` | `EXECUTE` |
| `authenticated` | Every operation function (`discover`, `jobs`, `my_applications`, `set_availability`, `apply`, `withdraw`, `save_job`, `save_player`, `recruiter_teams`, `recruiter_jobs`, `recruiter_applicants`, `draft_job`, `close_job`, `recruiter_transition`, `my_alert_preferences`, `set_alert_preferences`, `my_matching_alerts`, `dismiss_alert`) | `EXECUTE` |
| `authenticated` | `availability` | `SELECT, INSERT, UPDATE, DELETE` |
| `authenticated` | `recruiter_authorizations` | `SELECT` only |
| `authenticated` | `opportunities` | `SELECT, INSERT, UPDATE` |
| `authenticated` | `applications` | `SELECT, INSERT, UPDATE` |
| `authenticated` | `saved_opportunities`, `saved_players`, `alert_preferences`, `dismissed_alerts` | `SELECT, INSERT, UPDATE, DELETE` |
| `authenticated` | `operation_quota_limits` | `SELECT` only |
| `authenticated` | `operation_quota_counters` | `SELECT, INSERT, UPDATE` (no `DELETE`) |
| `anon` | (all of the above) | **none — explicitly revoked / never granted** |
| `service_role` | (all of the above) | **none — explicitly revoked / never granted** |
| `PUBLIC` | (all of the above) | **none** |

All functions are `SECURITY INVOKER`; there is no `SECURITY DEFINER` and no
`GRANT` in any Player Market candidate except the grants in this adapter.
Table privileges are inert without a matching RLS policy: the policies in
§2(3) are what actually permit or deny each row. The quota counters have no
`DELETE` policy, so a caller cannot delete their own counter to reset quota.

## 4. Quota limits (proposed — owner approval required)

Seeded with `INSERT ... ON CONFLICT DO NOTHING`, so re-application never
overwrites owner-approved values. These are **proposals, not approved
values**; the owner must approve them or supply their own before application.

| Ops | Proposed limit |
|---|---|
| Reads — `discover`, `jobs`, `my_applications`, `recruiter_teams`, `recruiter_jobs`, `recruiter_applicants`, `my_alert_preferences`, `my_matching_alerts` | 200 / day each |
| Writes — `set_availability`, `apply`, `save_job`, `save_player`, `draft_job`, `recruiter_transition`, `set_alert_preferences` | 50 / day each |
| Exempt (never consume quota, no limit row) — `withdraw`, `close_job`, `dismiss_alert`, `set_availability` with `days=0` (opt-out), `save_job`/`save_player` with `save=false` (unsave), `set_alert_preferences` with `enabled=false` (disable), `recruiter_transition` with `status='closed'` | — |

The tiny values used in the rehearsal (`jobs=2/day`, `apply=1/day`) are test
values only and are **not** the proposed production values. Counters are
per actor, per action, per UTC day; they reset on a new UTC day (proven in
§6, driver-3).

## 5. Deliberate deviations and non-findings

- **Cap lookup drops `FOR SHARE`.** The quota candidate reads the cap with
  `SELECT max_per_day ... FOR SHARE`. Under RLS (enabled and forced, with
  only a `SELECT` policy on `operation_quota_limits`), a row-locking clause
  requires an `UPDATE` policy; with none, the locked row is invisible, the
  cap lookup returns `NULL`, and every quota reservation returns false
  (dispatcher raises 54000). Proven in rehearsal: plain `SELECT` returned
  the cap; `FOR SHARE` and `FOR UPDATE` returned 0 rows as `authenticated`.
  Granting `UPDATE` on the limits table would let callers raise their own
  caps, so the adapter removes `FOR SHARE` and documents it. The cap rows
  are owner-managed and effectively static; concurrency control is the atomic
  counters upsert (`ON CONFLICT` with the conditional `WHERE used < cap`),
  which is unchanged and is proven by the concurrency test (§6, D3-1).
- **No `discover()` fix.** During rehearsal a `p.region` reference in the
  `discover()` definition looked like a reference to a non-existent
  `profiles.region` column (production `profiles` has 59 columns and no
  `region`). Proven to be the parameter `p_region`, not the column:
  the definition contains no literal `p.region`, and `discover()` returns
  rows correctly. There is no `discover()` bug; the adapter does not touch it.
- **Auth-schema grants are a rehearsal-stub gap, not a production defect.**
  The CLI dump excludes Supabase-managed schemas, so the rehearsal rebuilt
  `auth` by hand (`auth.users`, `auth.sessions`, `auth.mfa_factors`,
  `auth.uid()`, `auth.jwt()`, `auth.role()`). The stub initially lacked
  `USAGE` on the `auth` schema and the `SELECT`/`EXECUTE` grants that real
  Supabase provides by default; those were added in the rehearsal only. The
  adapter does not grant auth-schema privileges.

## 6. Acceptance evidence summary

**Isolated tests** (`supabase/tests/`, disposable empty DB
`hoopcheck_player_market_test`): `player_market_operations_isolated.sql`
PASS; `player_market_private_foundation_isolated.sql` PASS;
`player_market_session_mfa_isolated.sql` is a continuation fixture invoked
by the operations test, not standalone (it fails standalone by design).

**Actual-schema rehearsal** (2026-12-04, disposable pinned container
`supabase/postgres:17.12.0.004`, image digest
`sha256:217546a793146a0e6b518e98f034ef0d30a072fea7da694562a34a423e59573`,
production baseline catalog restored from the 2026-12-04 CLI dump; the
adapter applied inside the container only, never to production). Drivers:

| Driver | Result |
|---|---|
| `pm-driver-1.sql` (37 checks, 44 check lines) | **41 PASS / 3 non-pass** |
| `pm-driver-2.sql` (supplementary, 4 checks) | **4 PASS / 0 FAIL** |
| `pm-driver-3.sh` (concurrency + rollover, 2 checks) | **2 PASS / 0 FAIL** |

What passed (driver-1 + driver-2 + driver-3): canonical player and
canonical recruiter succeed on their allowed operations (`recruiter_teams`,
`recruiter_jobs`, `discover`, `set_availability`, `draft_job`, `apply`,
`recruiter_applicants`, forward `recruiter_transition`, `save_job`/`save_player`
idem­potent, alert preferences, `my_matching_alerts`, `my_applications`);
**denied** — guest (`anon`), fan, forged `service_role` JWT, expired session,
foreign session, revoked session, frozen account, pending-deletion account,
unsatisfied MFA (`aal1`), cross-role `draft_job`/`set_availability`/`apply`;
**satisfied MFA** (`aal2`, verified factor) succeeds; **bilateral blocks**
hide the player from `discover` and the job from matching alerts in both
directions and restore on removal; **quota exhaustion** (jobs and apply
raise 54000 at the cap); **quota concurrency** (two parallel sessions racing
for one jobs slot: exactly one succeeded, exactly one raised 54000,
counter = 1); **UTC-day rollover** (counter moved to yesterday, next op
succeeds and the counter resets to 1 for today); **failed apply to a draft**
raises 42501 and the quota counter does not move (rollback, D2-1);
**consent withdrawal** (opt-out removes the availability row and the player
is no longer discoverable); **exempt ops** (`close_job`, `dismiss_alert`,
owner `withdraw`) do not consume quota; **cross-owner withdraw** and
**backward `recruiter_transition`** return boolean `false` and leave the
application status unchanged (the functions' designed contract — see §8).

The three driver-1 non-passes are test-ordering artifacts, each proven by
driver-2: CHECK 08 (`apply_to_draft_rollback`) got 54000 because CHECK 07
had already consumed the 1/day test apply quota — the rollback property
itself is proven by D2-1 (42501, counter unchanged 0 → 0). CHECK 18 and
CHECK 21b (`my_matching_alerts` returned `[]`) are correct function
behavior: `my_matching_alerts()` excludes jobs the player already applied
to (`NOT EXISTS ... applications`), and the player had applied to the only
matching job; D2-2/D2-4 prove an unapplied matching job is returned and
that block removal restores it.

**What the rehearsal did not prove:** the live HTTP route (no PostgREST /
GoTrue in the container; the SQL layer was tested directly as the
`authenticated` role); the admin-only deletion-request read policy (one
policy could not be restored from the dump — admin-only, not on the PM
path); and the trigger conflict in §7 (the rehearsal disabled that trigger).

## 7. Pre-activation blockers (read before authorizing)

1. **BLOCKER — recruiter-profile visibility trigger.** Production has a
   `BEFORE INSERT OR UPDATE` trigger `enforce_private_nonplayer_profiles` on
   `public.profiles` that forces `profile_visibility='private'` (and clears
   `current_country`, `current_team`, `avatar_url`) for `manager`, `scout`,
   `agent`, and `fan`. `eligible()` reads the recruiter's profile through
   RLS, which for a non-own profile requires `profile_visibility='public'`.
   Therefore, as a player, `eligible()` for a manager/agent/scout recruiter
   is always false, `job_visible()` is always false, and **no
   manager/agent/scout job can ever be visible to a player** through the
   current functions. Only `coach` (not in the trigger's list) can hold a
   public profile, so only coach recruiters' jobs can be visible today.
   The adapter does **not** change this trigger. The owner must resolve the
   conflict before activation — options: (a) amend the trigger to permit
   recruiter visibility, (b) make `eligible()`/`job_visible()`
   `SECURITY DEFINER` (a separate design and security review), or (c)
   explicitly restrict the market to coach recruiters. In the rehearsal the
   trigger was disabled and the manager set to `public` (a rehearsal-only
   deviation) so the flow could be exercised; that deviation is **not** part
   of this adapter and must not be applied to production as a side effect.
2. **Quota limits need owner approval** (§4). Do not apply with the proposed
   values unless the owner approves them (or supplies their own).
3. **Isolated-test assertion must be updated.**
   `supabase/tests/player_market_session_mfa_isolated.sql` asserts that
   `anon`/`authenticated`/`service_role` hold **no** `EXECUTE` on `actor()`
   or `public.player_market_execute(jsonb)` ("Execution grant leaked").
   That assertion describes the pre-authorization (still-held) state. After
   this adapter, `authenticated` `EXECUTE` is intentional, so update that
   assertion to the post-authorization grant set (`authenticated` `EXECUTE`;
   `anon`/`service_role` still none) before applying the adapter, or the
   test will fail against the authorized state.
4. **The HTTP route still hard-holds.** `MARKET_DATABASE_ACCEPTED` is
   `false` in `app/api/player-market/route.ts`, so the HTTP route refuses
   requests even after this adapter is applied. Flipping that flag is a
   separate code change and deployment, and a separate authorization.

## 8. Security implications

- **Least privilege:** `authenticated` only; no `anon`, no `service_role`,
  no `PUBLIC`, no `SECURITY DEFINER`, no separate execution role. All
  functions are `SECURITY INVOKER` and all tables are RLS enabled and
  forced. The dispatcher is authoritative: it validates identity
  (`actor()` + `confirm_active_account_session()` + `mfa_satisfied()`),
  role, per-op key whitelist, and field types before any dispatch, and it
  reserves quota before the operation runs; a failed operation rolls the
  quota reservation back with it.
- **Denial is by exception or by boolean `false`.** Identity/role/quota
  denials raise (`42501` / `54000` / `22023`). Operation-level refusals
  that are not privilege errors return boolean `false` and change nothing:
  `withdraw()` returns `false` for a cross-owner attempt,
  `recruiter_transition()` returns `false` for an invalid (backward)
  transition. Clients must treat `false` as "not performed"; the security
  property (nothing is modified) holds either way, and the rehearsal
  verifies the row is unchanged in both cases.
- **The two shared-table policies are narrow.** `user_blocks` gets a
  read-only policy for rows where the caller is the *blocked* party
  (the complement of the existing blocker-side policy); `account_deletion_requests`
  gets a read-only policy limited to rows whose status is an active
  deletion state. Neither grants writes, and neither exposes other users'
  unrelated rows.
- **Quota counters cannot be reset by callers.** There is no `DELETE`
  policy on `operation_quota_counters`, and the limits table is
  `SELECT`-only for `authenticated`, so callers cannot raise their own caps
  or erase their usage. Only a privileged (owner/DBA) role can change limits
  or counters.
- **What this does not change:** the `enforce_private_nonplayer_profiles`
  trigger (§7.1), the `prevent_user_privileged_profile_fields` trigger, any
  profile or auth data, any other schema, the HTTP route flag, or any
  production row. The adapter creates no data rows except the seeded quota
  limit rows.

## 9. Exact rollback procedure

The adapter is forward-only; rollback is a separate manual procedure run by
 a privileged role (e.g. the database owner) against production. It restores
the exact pre-apply state (dispatcher = review-only version, no quota
objects, no `pm_*` policies, no shared-table policies, no `authenticated`
grants). Run in this order, in a single transaction, and verify each step:

1. Revoke the grants:
   `REVOKE ALL ON SCHEMA hoopcheck_player_market FROM authenticated;`
   `REVOKE ALL ON FUNCTION public.player_market_execute(jsonb) FROM authenticated;`
   `REVOKE ALL ON FUNCTION hoopcheck_player_market.execute_operation(jsonb) FROM authenticated;`
   `REVOKE ALL ON FUNCTION hoopcheck_player_market.consume_operation_quota(text) FROM authenticated;`
   plus `REVOKE ALL ON FUNCTION ... FROM authenticated;` for `actor()`,
   `eligible(uuid, text[])`, `unblocked(uuid, uuid)`, `job_visible(uuid, uuid)`,
   `recruiter_for(uuid)` and every operation function listed in §3, and
   `REVOKE ALL ON TABLE ... FROM authenticated;` for the ten PM tables.
   Confirm `anon`/`service_role`/`PUBLIC` still hold nothing.
2. Drop the policies: `DROP POLICY IF EXISTS` for all 31 `pm_*` policies on
   the ten PM tables, and for `user_blocks_pm_bilateral_read` and
   `account_deletion_requests_pm_eligibility_read`.
3. Drop the quota objects: `DROP TABLE IF EXISTS
   hoopcheck_player_market.operation_quota_counters; DROP TABLE IF EXISTS
   hoopcheck_player_market.operation_quota_limits; DROP FUNCTION IF EXISTS
   hoopcheck_player_market.consume_operation_quota(text);`
   (Dropping the limits table also removes the seeded limit rows.)
4. Restore the dispatcher: replace `hoopcheck_player_market.execute_operation(jsonb)`
   with the review-only version in
   `supabase/candidates/player_market_dispatch_review_only.sql` (plain `CASE`
   dispatch, no boundary guard, no quota) — or, if the pre-apply definition
   was preserved, restore that exact definition.
5. Verify the rollback: the eight PM tables still exist with RLS enabled
   and forced and zero policies; `authenticated` holds no `EXECUTE` on the
   wrapper or dispatcher; `consume_operation_quota` and the quota tables do
   not exist; the HTTP route still hard-holds (`MARKET_DATABASE_ACCEPTED`
   is `false`). The underlying PM functions and tables are **not** dropped
   by this rollback (they pre-existed in production).

## 10. Authorization required

The owner must explicitly approve, before anyone applies the candidate:

1. The adapter SQL as written (file + SHA-256 in §1).
2. The quota limits in §4 (or the owner's own values).
3. The two shared-table policies in §2(4).
4. The `authenticated`-only grant model in §3.
5. A resolution for the trigger conflict in §7.1 — the adapter must not be
   applied until that conflict is resolved, or the owner explicitly accepts
   that only coach recruiters' jobs will be visible.
6. The test-assertion update in §7.3 (to be made on the branch before
   application).

Flipping `MARKET_DATABASE_ACCEPTED` is a separate authorization and a
separate change; this brief does not authorize it.
