# HoopGroups Realtime — Production Authorization Brief

**Status: NOT APPLIED. This is a review-only decision package. Nothing in
this brief authorizes applying anything to production. A separate, explicit
owner authorization is required before anyone applies the candidate.**

**Date:** 2026-12-04. **Branch:** `fix/consolidated-feature-acceptance-20261204`
(PR #1302). **Workstream:** 2 (HoopGroups).

## 1. The candidate (exact SQL)

- **File:** `supabase/candidates/hoopgroups_realtime_publication_forward_review_only.sql`
- **Lines:** 92. **SHA-256:**
  `a14c3e15b41300a9f4c9a799348b474e62fb1c150059b19a01d3d4f3f3977a7`
- Verify the checksum before applying; if it differs, do not apply and
  re-review. The file is idempotent: each table is added only if it is not
  already a member of the publication (checked against
  `pg_publication_tables`), so re-running it is safe. It contains a
  verification block that raises unless all eight tables are members and
  ends with `HOOPGROUPS REALTIME VERIFICATION PASS`.
- The file makes **no** data change, creates **no** table, function, policy,
  or grant, and changes **no** client code. It only changes publication
  membership. It does **not** create files under `supabase/migrations/`.

## 2. What production change it makes

**Current production state** (2026-12-04, from the live schema dump): the
publication `supabase_realtime` contains exactly four tables —
`fan_live_chat_messages`, `fan_live_chat_presence`, `fan_live_games`,
`player_contact_messages` — and **none** of the eight `hoop_group_*` tables.

**After this candidate**, the publication also contains the eight tables:

| Table | RLS | Production policies |
|---|---|---|
| `public.hoop_group_spaces` | enabled, not forced | 7 |
| `public.hoop_group_channels` | enabled, not forced | 7 |
| `public.hoop_group_posts` | enabled, not forced | 7 |
| `public.hoop_group_members` | enabled, not forced | 4 |
| `public.hoop_group_post_reads` | enabled, not forced | 2 |
| `public.hoop_group_blocks` | enabled, not forced | 5 |
| `public.hoop_group_reports` | enabled, not forced | 4 |
| `public.hoop_group_moderation_events` | enabled, not forced | 2 |

That is the complete set of `hoop_group_*` tables in production (verified by
`CREATE TABLE` in the 2026-12-04 schema dump). `hoop_group_unread_counts` and
`hoop_group_alerts` are not tables (they are derived/views), so they are not
in the publication. After application the publication holds 12 tables (the
four existing plus these eight). No other publication membership changes.

The client subscribes today to `hoop_group_posts`, channel-scoped
(`table:"hoop_group_posts"`, `filter="channel_id=eq."+channelId`). The
other seven tables are included so the publication covers the full
HoopGroups domain (spaces, channels, membership, reads, blocks, reports,
moderation events) rather than a single table; a table that no client
subscribes to generates no realtime traffic.

## 3. Permissions granted (role by role)

**None.** This candidate grants no privilege to any role. It contains no
`GRANT`, no `REVOKE`, no new role, no policy, and no function. Publication
membership is not a grant: it only controls which tables' changes the
realtime server will broadcast to subscribers that are already authorized.
Authorization for a subscriber is governed by Row Level Security on each
table (§6), not by this publication.

| Grantee | Object | Privilege |
|---|---|---|
| (all roles) | (all objects) | **none granted by this candidate** |

## 4. Polling (the fallback that works without realtime)

Polling is already implemented on both surfaces and is the fallback that
keeps HoopGroups working whether or not realtime is enabled. No code change
was needed in this stage.

| Surface | File | Poll |
|---|---|---|
| Mobile | `apps/mobile/components/HoopGroupsChannels.tsx` | `setInterval(() => void loadPosts(), 25000)` — re-reads posts every 25 s; also re-loads when the app returns to the foreground (`AppState` `"active"`); the timer is cleared on cleanup (`clearInterval(refreshTimer)`) |
| Web | `app/hoopgroups/page.tsx` | `window.setInterval(() => { void readMessages(); }, 15000)` — re-reads messages every 15 s; pauses on `visibilitychange` to hidden (stops realtime, clears snapshots) and re-reads on visible; the timer is cleared on cleanup (`window.clearInterval(interval)`) |

Both surfaces also use a coalescing refresh queue
(`apps/mobile/src/native/hoopGroupsRefresh.ts`, `createGroupRefreshQueue`)
so a burst of realtime invalidations produces a single re-read, and so the
queue stops when its scope is lost. The realtime subscription is gated by
`HOOPGROUPS_REALTIME_ENABLED==="true"` and, for private channels, by
`socketAllowed` (channel visible **and** private access enabled). On
`CHANNEL_ERROR`, `TIMED_OUT`, or `CLOSED` the channel is stopped and removed
(`supabase.removeChannel(previous)`), and polling continues. A private group
therefore keeps working on caller-scoped polling even if its socket is never
opened or is closed.

## 5. Acceptance evidence summary

**HoopGroups native tests** (2026-12-04, `apps/mobile`,
`node --experimental-strip-types --test scripts/hoopgroups*.test.mjs scripts/check-hoopgroups*.test.mjs scripts/build12-hoopgroups*.test.mjs`):
**exit 0, 29 tests, 29 pass, 0 fail.** The files run include
`hoopgroups-realtime.test.mjs` (refresh-queue burst coalescing, scope loss,
cancel/dispose; and static assertions on both the native and the web file for
the channel-scoped `hoop_group_posts` subscription, `SUBSCRIBED` /
`CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED` handling, `removeChannel`, lifecycle
cleanup, the `HOOPGROUPS_REALTIME_ENABLED` gate, private-channel
`socketAllowed`, blocked-IDs read, and the presence of `setInterval`),
plus `hoopgroups-send`, `hoopgroups-replies`, `hoopgroups-outbox`,
`hoopgroups-outbox-private-access`, `hoopgroups-read`,
`hoopgroups-channel-access`, `hoopgroups-alerts`,
`hoopgroups-directory-page`, `check-hoopgroups-controls`,
`check-hoopgroups-v2`, and `build12-hoopgroups-customize`. (The
`MODULE_TYPELESS_PACKAGE_JSON` lines in the log are Node warnings about the
`.ts` sources, not failures.)

**Realtime candidate validation** (2026-12-04, disposable pinned container
`supabase/postgres:17.12.0.004`, database `hoopcheck_pm_actual`, which holds
the restored production baseline; the candidate was applied inside the
container only, never to production). The rehearsal database had no
`supabase_realtime` publication (the schema restore does not create the
Supabase-managed publication), so an empty publication was created there
for the test:

- First apply: exit 0; all eight tables added (one `NOTICE` each);
  `HOOPGROUPS REALTIME VERIFICATION PASS`; membership query confirmed all
eight tables.
- Second apply (idempotency): exit 0; all eight reported `already in
  supabase_realtime`; verification passed again.
- The test publication was then dropped, restoring the rehearsal database.

**What was not proven in rehearsal:** a live realtime round-trip (no
Realtime server runs in the disposable container, so no socket was opened
and no change was observed arriving over a channel). What is proven is the
candidate's SQL (adds exactly the eight tables, idempotent, verification
block works), the polling fallback (code + 29 passing tests), and the client
gating (static assertions in the realtime test). A live socket round-trip
against a staging Supabase project is still the step that would prove
end-to-end delivery; it is not authorized or performed here.

## 6. Security implications

- **Realtime respects Row Level Security.** Every one of the eight tables
has RLS enabled in production (see §2). Publishing a table does not bypass
its policies: a subscriber only receives rows its RLS policies permit, and
only for the operations its policies allow. None of the eight is `FORCED`
(RLS forced off for the owner), which is the standard owner bypass; it does
not affect realtime subscribers, who connect as the authenticated user, not
as the owner.
- **Private groups.** The client opens a socket for a private channel only
when `socketAllowed` is true (the channel is visible **and** private access
is enabled for the caller), and the subscription is channel-scoped
(`channel_id=eq.<id>`). A caller who cannot see a private channel gets no
socket for it and keeps polling. The publication itself does not distinguish
public from private groups — it broadcasts changes for all eight tables,
and RLS plus the client gate are what keep a private group's rows from
reaching a caller who must not see them. The owner should confirm the
private-realtime design has passed acceptance (see §7.2) before applying.
- **Moderation and blocks are enforced in the read path, not by the
  publication.** The native feed only shows a post when
  `post.moderation_status==="approved"` or the post is the caller's own
  pending post, and both surfaces read the caller's blocked IDs
  (`readGroupBlockedIds`) before subscribing. Publishing the tables does not
  change those checks.
- **No new privilege.** Because the candidate grants nothing, it cannot
  widen who may read or write HoopGroups data; it only makes changes to the
eight tables *deliverable* over realtime to callers RLS already permits.
- **Polling is unaffected.** The 25 s (mobile) / 15 s (web) poll continues
  whether or not this candidate is applied, so applying it cannot make the
  feed stop updating; at most it adds socket-driven refresh on top of the
  poll.

## 7. Exact rollback procedure

The candidate is forward-only; rollback is a separate manual procedure run
by a privileged role against production. It restores the publication to the
four-table state. Run in this order and verify after:

1. For each of the eight tables, run:
   `ALTER PUBLICATION "supabase_realtime" DROP TABLE ONLY "public"."<table>";`
   (Tables: `hoop_group_spaces`, `hoop_group_channels`, `hoop_group_posts`,
   `hoop_group_members`, `hoop_group_post_reads`, `hoop_group_blocks`,
   `hoop_group_reports`, `hoop_group_moderation_events`.)
2. Verify: `SELECT tablename FROM pg_publication_tables WHERE pubname =
   'supabase_realtime' ORDER BY tablename;` must return exactly the four
   original tables (`fan_live_chat_messages`, `fan_live_chat_presence`,
   `fan_live_games`, `player_contact_messages`) and none of the eight.
3. Dropping a table from the publication does not delete the table, its
   rows, its policies, or any client code. The polling fallback keeps
   working throughout.

## 8. Authorization required

The owner must explicitly approve, before anyone applies the candidate:

1. The candidate SQL as written (file + SHA-256 in §1).
2. Adding all eight `hoop_group_*` tables in §2 to `supabase_realtime`
   (the publication will then hold 12 tables).
3. The private-group consideration in §6: confirm the private realtime
   design (channel-scoped subscription + `socketAllowed` gating + RLS) has
   passed acceptance, or explicitly accept that private groups will use
   realtime once this is applied. If the owner wants private groups to stay
   on polling only, do **not** apply this candidate until that scope is
   decided — the client gate can already keep a private socket closed, but
   the publication is what makes the broadcast possible.

Applying this candidate does not enable realtime in the clients by itself:
the clients also require `HOOPGROUPS_REALTIME_ENABLED` to be `"true"`
(a client configuration, separate from this database change). Enabling that
flag is a separate configuration step and a separate authorization.
