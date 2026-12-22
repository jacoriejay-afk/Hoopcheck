# HoopStories migration promotion — 2026-12-22

Promotes the reviewed HoopStories candidates in `supabase/candidates/` into
`supabase/migrations/`, following the #1740 push-promotion pattern: each
migration body is the candidate **verbatim**; only the candidate's
review-only banner is replaced by a promotion header. Candidate files stay
in place as the review record and must NOT be applied separately.
Candidate bytes were verified against main by git blob SHA-1 for every
file before promotion.

Base state verified Dec 22, 2026: main `634c48e4` at task verification
(main has since advanced by one app-only merge, #1747, to `c879b8e1`;
no migration or candidate changed). 265 migrations on main, latest
`20261222110200_deletion_completion_receipt_writer.sql`, zero
`hoop_story` objects in `supabase/migrations`. New timestamps start at
`20261222120000` to stay clear of the in-flight push promotion's
`20261222110300`/`20261222110400` as well.

## Dependency order (as promoted)

| # | Migration | Candidate | Creates / changes |
|---|---|---|---|
| 1 | `20261222120000_hoop_story_video_jobs.sql` | `hoop_story_video_jobs_review_only.sql` | `public.hoop_story_video_jobs` (+ pending index). Guard: private bucket `hoopfeed-private-videos` must exist. |
| 2 | `20261222120100_hoop_story_video_inspection.sql` | `hoop_story_video_inspection_review_only.sql` | Schema `hoopcheck_story_inspection`; `config` (enabled=false); inspection columns/constraints on jobs; storage policy `story_quarantine_no_client_objects`; `public.claim/finish_story_video_inspection`. |
| 3 | `20261222120200_hoop_story_video_transcode.sql` | `hoop_story_video_transcode_review_only.sql` | `transcode_config` (false), `transcodes`, `source_current`, storage policy `story_processed_no_client_objects`, `public.claim/finish_story_video_transcode`. |
| 4 | `20261222120300_hoop_story_video_review_lifecycle.sql` | `hoop_story_video_review_lifecycle_review_only.sql` | `review_config` (false), `reviews`, **`output_current`** (called at runtime by #5, #6, #8 — this is why lifecycle precedes them), `public.story_video_owner_status / review_asset / record_story_video_review / owner_jobs / review_queue / revoke_story_video_review`. |
| 5 | `20261222120400_hoop_story_video_automated_moderation.sql` | `hoop_story_video_automated_moderation_review_only.sql` | Role `hoopcheck_story_machine_moderator`; `machine_config` (false), `machine_scans`, `claim/finish_machine_story_scan`. |
| 6 | `20261222120500_hoop_story_supplemental_reservations.sql` | `hoop_story_supplemental_reservations_review_only.sql` | Roles `hoopcheck_story_supplemental_executor` / `_stopper`; `supplemental_config` (false), `supplemental_permits`, `supplemental_requests`, `supplemental_current / check_supplemental_scan / begin_supplemental_attempt / reserve_supplemental_caption / stop_supplemental_attempt / reserve_supplemental_request / settle_supplemental_request`. |
| 7 | `20261222120600_step1_community_photo_stories.sql` | `step1_community_photo_stories_review_only.sql` | No story-table dependency. Revokes unused anon SELECT on `public.feed_posts`; `private.hoopfeed_community_story_author`; policy `eligible community photo stories read`; `public.confirm_community_photo_story_policy`. Placed before #8 because #8's guard requires anon to hold no SELECT on `feed_posts`. |
| 8 | `20261222120700_hoop_story_video_publication.sql` | `hoop_story_video_publication_review_only.sql` | `publication_config` (false), `publications`, `approved_current`, `private.publish_reviewed_story_video` + public wrapper, `private.reviewed_story_video_visible`, policy `reviewed_story_video_read_guard`, `guard_published_video` + trigger `reviewed_story_video_write_guard`, `public.resolve_reviewed_story_video`. |
| 9 | `20261222120800_hoop_story_private_checks.sql` | `hoop_story_private_checks_review_only.sql` | No story-table dependency. `private.story_checks` (+ policy), `private.story_check_post_ok / story_check_viewer / story_check_author_count`. |
| 10 | `20261222120900_hoopstory_private_reply_accepted_hoopchat.sql` | `hoopstory_private_reply_accepted_hoopchat_review_only.sql` | No story-table dependency. `public.reply_to_story_via_accepted_hoopchat` (grants revoked from all client roles in-body, as reviewed). **Amended Dec 22, 2026 under the owner's DM-2 decision (see the resolved-decision section below): delivery rerouted from legacy `public.player_contact_messages` to DM-2 (`hoop_dm_private.route()` + `public.hoop_dm_send`); the file's header records this as deviations 3–4.** |

All six config singletons (`config`, `transcode_config`, `review_config`,
`machine_config`, `supplemental_config`, `publication_config`) are inserted
`enabled=false`. Installation alone activates nothing.

## Deviations from the candidate bodies

1. **Banner → promotion header only** (the #1740 pattern), in all 10 files.
   No SQL statement was added, removed, or rewritten.
2. **Order change vs the candidates' implied chain:** the review-lifecycle
   candidate (#4) is promoted *before* automated moderation (#5) and
   supplemental reservations (#6), because lifecycle defines
   `hoopcheck_story_inspection.output_current(...)`, which both call.
   The supplemental candidate's own header ("depends on the existing
   machine-scan candidate") is respected: #6 follows #5.
3. **Step-1 photo Stories (#7) is placed before publication (#8)** — its
   `REVOKE SELECT ON public.feed_posts FROM anon` is a precondition of
   #8's guard (`has_table_privilege('anon','public.feed_posts','SELECT')`
   must be false). On a baseline where anon already lacks SELECT, the
   revoke is a no-op and the order is harmless either way.
4. **Step-1 header wording:** the candidate body has no explicit
   `BEGIN/COMMIT` wrapper (all other nine do). Kept verbatim; its header
   says to apply it inside a single transaction. This is the only file
   whose header does not claim a single-transaction body.
5. **No idempotency rewrites.** Bodies were NOT converted to
   `IF NOT EXISTS` / `CREATE OR REPLACE` form. Repo convention (#1740 push
   promotion, deletion promotions `20261222100000+`) is fail-closed:
   nine files are single transactions that roll back fully on the first
   pre-existing object, so a re-run can never double-apply or partially
   apply. Which files are already effective in a target project is a
   pre-install catalog decision (below), not something the migration
   silently papers over — a silent no-op would mask exactly the drift
   the isolated project is known to have.

6. **Reply visibility fix (file #10 only, Task B safeguard verification,
   Dec 22, 2026):** the candidate never checked story visibility — a
   holder of a stale accepted pair who could no longer view the story
   could still invoke `reply_to_story_via_accepted_hoopchat` directly.
   The promoted body adds
   `AND private.hoopfeed_can_read_author(s.author_id) IS TRUE` to the
   eligibility CTE — the exact follower + profile-visibility +
   bilateral-block predicate created by merged migration
   `20261113182500_hoopfeed_follower_only_read_rls.sql` and used by the
   follower-only feed read RLS. (The client comment in
   `lib/hoopfeed/private-story-reply.ts` claims the RPC "enforces story
   visibility and expiry atomically" — expiry yes, visibility only with
   this fix.) Rehearsed: with the predicate true the reply inserts and
   returns its id; with it false the RPC returns NULL and inserts
   nothing.
7. **Post16 hard prerequisite (file #10 only):**
   `private.post16_account_interaction_allowed(uuid)` is created by **no**
   merged migration — it exists only in candidate
   `post16_global_block_boundary_review_only.sql` (function + five
   restrictive policies; a wider change outside this promotion's scope,
   not promoted here) and appears in merged migrations only as a
   prerequisite guard (e.g. `20261217090030`). File #10 therefore carries
   a `DO` guard after `BEGIN` that fails closed with a named error if
   `post16_account_interaction_allowed` or `hoopfeed_can_read_author`
   is absent. Rehearsed: with post16 dropped, the file fails at the
   guard and creates nothing. Wherever the live catalog shows post16
   missing, installing it (via its own reviewed promotion) is a hard
   prerequisite for file #10 — same treatment as the other uninstalled
   dependencies in the checks below.

## Owner decision — DM-2 parity for Story replies: RESOLVED Dec 22, 2026 (23:19)

The owner decided: Story replies route through the existing DM-2
messaging engine; the legacy contact-messages path must not act as a
separate permission system. File #10 was amended in place on this
branch the same evening (its header records the change as deviations
3–4):

- Delivery lands in `hoop_dm_private.messages` via
  `public.hoop_dm_send`, in the pair's single DM-2 conversation,
  created when absent under `hoop_dm_private.route()` — so a first
  Story reply inherits who_can_message (incl. the
  'following'/'verified' downgrades), the message-request flow, club
  first-contact caps, agent/scout verification and bilateral blocking.
  `who_can_message='no_one'` additionally refuses into an existing
  accepted conversation (owner's "enforce existing messaging privacy
  settings").
- The accepted `player_contact_requests` row named by `p_request_id`
  remains only the pair handle the client resolves; it is no longer
  the message store and grants no permission by itself. Legacy rows in
  `public.player_contact_messages` are untouched — no history is
  rewritten, moved or duplicated.
- The function became plpgsql + SECURITY DEFINER (every DM-2 public
  entry point is DEFINER because `hoop_dm_private.*` is revoked from
  all client roles); the sender still derives from the caller's JWT
  via `hoop_dm_private.actor()`, which also enforces the DM server
  switch. Enablement posture is unchanged: EXECUTE stays revoked from
  all client roles, `signedNativeStoryRepliesAccepted` remains `false`
  in source, and replies still enable only after isolated acceptance
  plus a separate production authorization. The visibility fix
  (deviation 6) and the post16 prerequisite guard are carried
  unchanged, and the guard is extended to the DM-2 objects the body
  now depends on.
- Rehearsed separately on disposable PostgreSQL 17.5 with the real
  DM-1/DM-2 migrations applied under a stub baseline (35/35 checks):
  fan→player reply lands as a pending DM-2 request and the author
  cannot answer until `hoop_dm_accept`; mutual players route direct;
  a second reply reuses the same conversation with legacy history
  byte-identical; `who_can_message='no_one'` refused (existing and
  fresh pairs); blocks in either direction refused; non-follower and
  not-accepted pairs refused; expired story refused; duplicate
  submission stores exactly one message (same id + different body →
  22023); DM switch off → 42501; unverified agent refused; club daily
  cap → 54000; re-apply of the amended file fails closed.

## Excluded (not promoted, untouched)

- `hoop_story_exact_storage_cleanup_reservation_review_only.sql` — separate
  #1736 track; another workstream owns it.
- The `hoop_story_mux_*_review_only.sql` family (test permit, cleanup,
  cleanup candidate, media read, native preflight, retry once, audio test,
  cleanup reservation companions) — Mux **Test-only** candidates, not
  production migrations. HoopReels/Story Mux production processing remains
  disabled and held.

## Rehearsal evidence (local PostgreSQL 17.5, disposable cluster)

Stub baseline reproduced the Supabase surface the guards reference
(auth/storage schemas, private bucket row, feed baseline policy and
helper functions, contact-request tables).

- **Run A — empty database + stub baseline:** all 10 migrations applied
  in order, statement-level PASS 10/10. Post-inventory: 14 tables
  (incl. `public.hoop_story_video_jobs`, `private.story_checks`, 12 in
  `hoopcheck_story_inspection`), 30 story functions, 5 new policies,
  3 new roles. All six config singletons read back `enabled=false`.
  Default-off spot checks: `claim_story_video_inspection()` →
  `{"state":"disabled"}`; `claim_story_video_transcode()` →
  `{"state":"disabled"}`; unauthenticated publish attempt → `42501`.
- **Run B — re-apply the full set against the Run-A database** (the
  isolated-shape analogue): all 10 failed closed on their first
  pre-existing object (42P07/42710/42723), no partial application;
  post-run inventory unchanged (12 inspection tables) and
  `config.enabled` still `false`.
- **Updated file #10 (visibility fix + post16 guard):** applies cleanly
  on the populated rehearsal DB; visibility predicate true → reply row
  inserted and id returned; predicate false → NULL, zero inserts;
  post16 function dropped → file fails at the guard with the named
  'Story reply prerequisites missing' error and creates nothing.
  *(This bullet records the pre-amendment body. The DM-2 amendment of
  file #10 was rehearsed separately — see the resolved-decision
  section above.)*
- The repo's own fixture `supabase/tests/hoop_story_video_inspection_isolated.sql`
  additionally exercises files #1–#5 and #8 behaviorally (default-off,
  fencing, revocation) and is unchanged by this PR.

## Isolated-install readiness — NOT READY until live catalog checks pass

Recorded evidence (deletion isolated acceptance pack, Dec 22) establishes
that the isolated project `oibsppyngtbfaitlxlvl` carries
`hoopcheck_story_inspection` objects **installed direct-to-DB with no
source representation and no migration-ledger rows**, and the retention
package records `hoopcheck_story_inspection.reviews` plus the #1724
cleanup-reservation machinery there. Which of the ten promoted files are
already effective in that project is **unknown**. Do not install any of
these files into the isolated project until the coordinator/parent runs
these live catalog reads in the owner's signed-in dashboard session
(read-only; record verbatim):

1. Schemas present: `select schema_name from information_schema.schemata order by 1;`
2. Ledger (corroboration only — direct-to-DB installs leave no rows):
   `select version,name from supabase_migrations.schema_migrations order by version;`
3. Inspection-schema inventory:
   `select table_name from information_schema.tables where table_schema='hoopcheck_story_inspection' order by 1;`
   plus columns for `machine_scans`, `supplemental_permits`,
   `supplemental_requests`, `publications`, `reviews`, `transcodes`.
4. Function inventory:
   `select proname, pg_get_function_identity_arguments(oid) from pg_proc where pronamespace in ('hoopcheck_story_inspection'::regnamespace,'public'::regnamespace,'private'::regnamespace) and (proname like '%story%' or proname like '%supplemental%' or proname like '%machine%') order by 1,2;`
   — decides, per migration #2–#10, already-effective vs missing.
5. Jobs table + inspection columns:
   `select column_name from information_schema.columns where table_schema='public' and table_name='hoop_story_video_jobs' order by ordinal_position;`
6. Config singleton states (every one must read `enabled=false` before
   and after any install):
   `select 'config',enabled from hoopcheck_story_inspection.config union all select 'transcode_config',enabled from hoopcheck_story_inspection.transcode_config union all select 'review_config',enabled from hoopcheck_story_inspection.review_config union all select 'machine_config',enabled from hoopcheck_story_inspection.machine_config union all select 'supplemental_config',enabled from hoopcheck_story_inspection.supplemental_config union all select 'publication_config',enabled from hoopcheck_story_inspection.publication_config;`
   (Any missing table in this union = that migration not yet effective.)
7. Roles: `select rolname,rolcanlogin,rolbypassrls from pg_roles where rolname like 'hoopcheck_story%';`
8. Policies: `select polname,polrelid::regclass from pg_policy where polname like 'story%' or polname in ('eligible community photo stories read','reviewed_story_video_read_guard');`
   plus the exact-cleanup reservation objects from #1736, which share
   this schema — the per-file skip list must be reconciled with that
   track so neither promotion disturbs the other's objects.
9. Feed baseline for #7/#8/#9/#10 guards: anon table privilege on
   `public.feed_posts`, existence of `private.hoopfeed_can_read_author(uuid)`,
   `public.can_use_unified_hoopfeed()`, `public.confirm_active_account_session()`,
   `hoopcheck_security.mfa_satisfied()`, `private.post16_account_interaction_allowed(uuid)`,
   and the `unified hoopfeed approved posts read` policy.
   File #10 additionally requires
   `to_regprocedure('private.post16_account_interaction_allowed(uuid)')`
   to be non-NULL; if it is NULL, file #10 must not be installed until
   the post16 function is installed by its own reviewed route.
10. Bucket: `select id,public from storage.buckets where id='hoopfeed-private-videos';` (must be `public=false`).

Rule after the reads: install only the files whose objects are wholly
absent, in the order above; a file whose objects are partially present
is a STOP — reconcile object-by-object, never re-run the file blindly.

## Holds preserved

Nothing in this PR merges itself, deploys, enables any config, touches
PR #1555, migrations `20261220090000`/`20261220090100`, `eas.json`,
`app.json`, or the DM-1 switch/flags. The PR joins the serialized merge
queue for the coordinator to land in order.
