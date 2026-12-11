# FanFeed scoped publish package — acceptance note (SP-1)

Status: **prepared, NOT rehearsed, NOT applied.** Production remains
under the owner's STOP order; scoped mode stays behind the existing
default-off acceptance flags (`NEXT_PUBLIC_TEAM_HQ_DIRECTORY_ACCEPTED`
+ `TEAM_HQ_CAPABILITIES_ACCEPTED`, both must agree or the route holds).

## Why this package exists

The publish route's containment rule (correct, and preserved): a
women's grant must never publish into the men's ID-only feed. Two
things blocked the women's directory outright:

1. The only publication RPC, `team_hq_publish_moderated_update`, has
   no directory parameter and authorizes against men's claims/staff.
2. The storage contract itself: `team_fanfeed_posts.team_id` is an FK
   to `public.teams`, but women's club IDs live in
   `public.womens_teams` — a women's post cannot be inserted at all.

## What the package does

`fanfeed-scoped-publish-forward-rehearsal-only.sql` (sequenced after
the scoped-staff foundation and staff-social packages):

- Adds `directory` (`'men'|'women'`, default `'men'`) to
  `team_fanfeed_posts`, drops the single-table FK, and installs a
  directory-aware integrity trigger (men → `teams` with
  `basketball_type='mens'`; women → `womens_teams`). Cross-directory
  ID aliasing raises 23503 in both directions.
- Creates `public.team_hq_publish_moderated_update_scoped(actor,
  directory, team, body, image)` — service_role-only, mirroring the
  men's writer's profile/deletion/advisory-lock/validation gates, with
  authorization resolved through the scoped vocabulary: canonical
  approved claim via `private.team_hq_scoped_owner`, then owner-or-
  non-revoked-grant for the explicit actor, plus
  `private.team_hq_scoped_eligible(actor)`.
- Makes the delete policy directory-aware (`team_hq_can_manage` for
  women's rows; men's arm unchanged).

`fanfeed-scoped-publish-unused-rollback-rehearsal-only.sql` restores
the exact prior state and refuses to run if any women's rows exist.

## Code wiring (same change set)

- `lib/team-hq/team-fanfeed-mode.mjs` — scoped mode now publishes to
  both directories; legacy and held behavior unchanged.
- `app/api/team-fanfeed/route.ts` — the authorization probe binds the
  request's directory (`team_hq_can_manage` with `p_directory`), and
  the publish step calls the scoped writer for women's requests in
  scoped mode. Every failure path stays fail-closed: a missing RPC,
  a lost grant, or a moderation outage returns not-allowed and cleans
  up any uploaded image, exactly as before.
- `scripts/test-team-hq-staff-client.mjs` — the gate test's decision
  table and route assertions updated to the new contract.

## What remains before this can be called accepted

1. **Rehearse the SQL** in the isolated database lane (disposable
   PG 17 cluster + fixture suffix) — the fixture suffix for this
   package is the next preparation step; the forward/rollback pair
   has not yet been executed anywhere.
2. **Read path check**: the fan read policy's follow arm keys on
   `follow_relationships.target_id = team_id`; women's follows and
   the `/womens/<id>` directory routes must be re-verified against
   directory-tagged rows before scoped mode is enabled.
3. Production application is a separate owner authorization, gated
   on the STOP order lifting and the Phase 19 sequencing decision.
