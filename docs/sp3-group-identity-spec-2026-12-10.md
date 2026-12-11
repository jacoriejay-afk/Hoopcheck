# SP-3 — HoopGroups stable group identity migration

Date: 2026-12-10. Status: implemented behind a default-off flag on
`dev/social-20261210`; nothing in this document authorizes enabling the flag,
a production migration, or a cutover of the legacy team-keyed surfaces.

## Approved defaults (owner, 2026-12-10)

1. **Stable group UUID identity.** Every group — club fan group or community
   group — is addressed by an opaque UUID that never changes when the backing
   club is renamed, re-claimed, mirrored, or re-scoped.
2. **Designed alongside the SP-1 window.** SP-3 reuses the SP-1 scoped
   identity work (see §2) rather than inventing a parallel identity: the
   directory-scoped rehearsal foundation in
   `docs/team-hq-claim-boundary-review/` is the design ancestor, and SP-3 is
   the additive, public-schema promotion path for the team fan groups plus a
   unifying identity map for community groups.
3. **Membership operations flag-off until migration verified.** Join / leave /
   request operations resolved by group UUID stay disabled until the
   migration has been rehearsed (forward + rollback) against the restored
   production schema and the identity map coverage check passes. The flag is
   a database row (see §6), not a deploy-time constant, so verification state
   — not a code release — is what can turn it on, and only an operator with
   `service_role` can flip it.

## 1. Current state (surveyed 2026-12-10, verified in-repo)

### 1.1 Club fan groups — natural key

`public.team_fan_groups` (migration `20261106170000_team_fan_groups.sql`) is
keyed by the club itself:

```sql
create table public.team_fan_groups (
  team_id uuid primary key references public.teams(id) on delete cascade, ...
```

Every dependent table carries the same natural key:

| Table | Group reference today |
| --- | --- |
| `team_fan_group_moderators` | `team_id → team_fan_groups(team_id)` |
| `team_fan_group_members` | `team_id → team_fan_groups(team_id)`, PK `(team_id, user_id)` |
| `team_fan_group_join_requests` | `team_id → team_fan_groups(team_id)` |
| `team_fan_group_posts` | `team_id → team_fan_groups(team_id)` |
| `team_fan_group_comments` | via `post_id` only |
| `team_fan_group_reports` | `team_id → team_fan_groups(team_id)` |

Consequences: the group has no identity independent of the club row; a
women's mirror row can collide with a men's UUID (the exact defect the SP-1
acceptance note in
`docs/team-hq-claim-boundary-review/fan-group-identity-acceptance.md`
documents); renaming/re-claiming flows must reason about the club key, not a
group key; and no client can hold a durable link to "this group" that
survives directory re-scoping.

### 1.2 Community groups — already UUID-keyed

`public.hoop_group_spaces` (migration
`20261122100346_hoopgroups_community_channels_v1_20261122.sql`) already has
`id uuid primary key default gen_random_uuid()`, with
`hoop_group_channels.space_id`, `hoop_group_members.space_id`, and
`hoop_group_posts.channel_id` hanging off it. Community groups therefore need
no new key — they need to be *registered in the same identity map* so one
resolver serves both kinds.

### 1.3 The scoped group dispatcher and native modules

- Server/shared contract: `lib/team-hq/scoped-group-membership.mjs`
  (`requestScopedMembership`) speaks to the SP-1 rehearsal RPCs
  `fan_group_scoped_self_summary` / `fan_group_scoped_self_mutate` with a
  `{directory, clubId, groupId}` scope and strict receipt validation. Those
  RPCs exist only in the rollback-only rehearsal SQL under
  `docs/team-hq-claim-boundary-review/`; they are **not** in
  `supabase/migrations/` and have no application grants.
- Native: `apps/mobile/src/native/groupMembership.ts`
  (`setGroupMembership`, direct `hoop_group_members` writes under existing
  RLS for community spaces) and `groupMutation.ts`
  (`confirmGroupMutation`, token-pinned mutation confirmation) are the
  existing membership paths. Neither resolves a club fan group by an
  independent UUID today.
- CI: `.github/workflows/ci.yml` step *"Rehearse directory-scoped Fan Group
  identity and membership in disposable PostgreSQL"* rehearses the SP-1
  foundation files, and *"Verify scoped Fan Group membership transport"* runs
  `scripts/test-scoped-group-*.mjs`. SP-3 adds its own rehearsal in the same
  style (`supabase/tests/sp3_group_identity_isolated.sql`, §7) and a node
  contract test (`scripts/test-group-identity.mjs`).

## 2. Identity model

- `team_fan_groups.group_id uuid not null default gen_random_uuid()` with a
  unique constraint. Existing rows are backfilled by the column default at
  `ADD COLUMN` time; the value is then immutable in practice (no client grant
  can update `team_fan_groups`; a `BEFORE UPDATE` guard trigger rejects
  changes to `group_id`).
- `public.hoop_group_identity_map` is the single registry every resolver
  consults:

  | Column | Meaning |
  | --- | --- |
  | `group_id uuid primary key` | the stable identity |
  | `kind text` | `'team_fan'` or `'community'` |
  | `team_id uuid null` | set iff `kind='team_fan'`, FK → `team_fan_groups(team_id)` |
  | `space_id uuid null` | set iff `kind='community'`, FK → `hoop_group_spaces(id)` |
  | `created_at` | registration time |

  A check constraint enforces exactly one backing reference per kind. The
  map is populated for every existing fan group and every existing community
  space by the migration, and kept populated by triggers on
  `team_fan_groups` (insert) and `hoop_group_spaces` (insert) so new groups
  are registered atomically with creation.
- Dependent fan-group tables gain a nullable-then-backfilled
  `group_id uuid references team_fan_groups(group_id)` column
  (`team_fan_group_members`, `team_fan_group_moderators`,
  `team_fan_group_join_requests`, `team_fan_group_posts`,
  `team_fan_group_reports`). `team_id` columns are **kept** — this is an
  identity-mapping preservation, not a key swap: legacy readers keep working,
  Report/Block and moderation rows keep their existing linkage, and rollback
  is a pure column drop (§5).

## 3. Migration design

File: `supabase/migrations/20261210120000_sp3_group_uuid_identity.sql`.
Idempotent style matching neighbours (`if not exists`, `drop policy if
exists`, `create or replace function`). Steps:

1. Add `group_id` to `team_fan_groups`; unique index; immutability trigger.
2. Create `hoop_group_identity_map` (+ RLS on, no client policies; reads go
   through the resolver function in step 5).
3. Backfill the map from `team_fan_groups` and `hoop_group_spaces`.
4. Add + backfill `group_id` on the five dependent tables; add FKs and
   `(group_id, …)` indexes; a sync trigger on each dependent table fills
   `group_id` from `team_id` on insert when the writer only supplied the
   legacy key, so legacy writers keep working during the window.
5. `public.hoop_group_resolve(p_group_id uuid)` — `SECURITY DEFINER`,
   `search_path=''`, returns `{groupId, kind, teamId, spaceId}` for an
   authenticated caller, or raises `42501` for anon / unknown ids. Granted
   to `authenticated` only; the map table itself stays ungranted.
6. `public.hoop_group_identity_config` — singleton flag row,
   `membership_by_uuid_enabled boolean not null default false`, RLS on,
   all client access revoked; only `service_role` can read/write it.
7. `public.hoop_group_set_membership_by_id(p_group_id uuid, p_join boolean)`
   — `SECURITY DEFINER`. Fails closed (`42501`) unless the config flag is
   true. Resolves the group through the map; for `team_fan` groups it
   performs the join/leave against `team_fan_group_members` honouring the
   group's `join_mode` (`open` → immediate member row; `approval` → a
   `team_fan_group_join_requests` row with status `pending`, reusing the
   existing one-pending-request unique index); for `community` groups it
   writes `hoop_group_members`. Caller is always `auth.uid()`; no target
   user parameter exists. Returns the confirmed membership state, which the
   client must re-read and match (same receipt discipline as
   `scoped-group-membership.mjs`).

## 4. Code path

- `lib/team-hq/group-identity.mjs` (+ `.d.mts`): pure contract —
  `requestGroupById({enabled, groupId, userId, operation, getSession, rpc,
  signal})` mirroring `requestScopedMembership`'s session pinning, timeout,
  abort, and exact-receipt validation. Operations: `resolve`, `join`,
  `leave`. When `enabled !== true` it throws before any RPC call.
- `lib/social-release.ts`: server flag readers
  (`groupUuidIdentityEnabled()` → `HOOPCHECK_GROUP_UUID_IDENTITY_ENABLED`),
  env-based in the style of `lib/hoopdata-standings-preview-server.ts`.
- `apps/mobile/src/native/groupIdentity.ts`: native wrapper gated by
  `EXPO_PUBLIC_HOOPCHECK_GROUP_UUID_IDENTITY_ENABLED === "true"` (the
  established `EXPO_PUBLIC_*` pattern in `src/native/`); delegates to the
  shared contract shape and the existing Supabase client conventions of
  `groupMembership.ts`. Membership operations are only reachable when both
  the native flag is on **and** the database flag row is on — the RPC itself
  enforces the database side, so a stale client build cannot force it.

## 5. Rollback

`supabase/tests/sp3_group_identity_isolated.sql` rehearses forward and
rollback. Rollback = drop the resolver/membership functions, config table,
identity map, sync triggers, and the added `group_id` columns. No legacy
column or row is modified by the forward migration except the additive
backfill of the new columns, so rollback restores the pre-migration state
exactly; the rehearsal asserts table/column state after rollback.

## 6. Flag design

| Layer | Flag | Default |
| --- | --- | --- |
| Database | `hoop_group_identity_config.membership_by_uuid_enabled` | `false` |
| Server | `HOOPCHECK_GROUP_UUID_IDENTITY_ENABLED` env | unset = off |
| Native | `EXPO_PUBLIC_HOOPCHECK_GROUP_UUID_IDENTITY_ENABLED` | unset = off |

Resolution (read-only) may be enabled ahead of membership writes; membership
operations additionally require the database flag, which is the
"migration verified" gate from default (iii).

## 7. Verification

- `node --test scripts/test-group-identity.mjs` — contract tests (flag-off
  performs zero RPC calls; mismatched receipts rejected; session rotation
  rejected).
- `supabase/tests/sp3_group_identity_isolated.sql` — disposable-PG rehearsal:
  backfill coverage (every fan group and community space mapped exactly
  once), resolver behaviour for anon/authenticated, membership RPC refusing
  while the flag is off, join/leave/request flows with the flag on in the
  fixture only, and rollback state restoration.
- Preserved invariants: existing RLS on all touched tables is untouched;
  Report/Block tables are not modified; review anonymity and session
  isolation are unaffected (no policy changes).
