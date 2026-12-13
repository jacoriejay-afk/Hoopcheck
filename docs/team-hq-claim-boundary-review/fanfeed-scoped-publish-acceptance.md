# FanFeed scoped publish package — acceptance note (SP-1)

Status: **isolated fixture passed.** Production remains on hold. Scoped
mode requires the existing directory and staff capability flags.
Women's writing also requires `TEAM_HQ_WOMENS_FANFEED_ACCEPTED`.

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

- Adds `directory` and real cascading foreign keys to each directory
  through generated columns. A directory-aware trigger rejects invalid
  teams. A restrictive read policy keeps women's posts within the author
  and moderator boundary while existing follow readers still use an ID-only join.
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

1. Repeat the forward and rollback against the approved disposable
   schema. The synthetic PostgreSQL 17 fixture passed wrong-directory
   writer denial, legacy-follow isolation, author reads, cascades at a
   colliding ID, and restoration of the prior FK and grants.
2. Verify women's follow and directory routes against directory-tagged
   rows before authorizing women's publication or fan reads.
3. Production application requires separate owner authorization and the
   Phase 19 sequencing decision.
