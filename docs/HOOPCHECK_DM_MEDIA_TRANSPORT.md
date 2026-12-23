# HoopCheck DM media transport — promotion note

Migration: `supabase/migrations/20261223120000_dm_media_transport.sql`
Fixture: `supabase/candidates/tests/dm_media_transport_isolated.mjs`
CI: `.github/workflows/dm-media-transport-pglite.yml`

## Posture

Everything ships **disabled**:

- `hoop_dm_private.config.media_enabled = false`
- `hoop_dm_private.config.media_video_enabled = false`
- `hoop_dm_private.machine_config.enabled = false` (machine moderation)
- Bucket `hoop-dm-media` is private (`public = false`).
- The DM master switch (`hoop_dm_private.config.enabled`) is untouched.

No production application, flag flip, or worker provisioning is part of this
change. Activation is a separate owner step, per flag, after acceptance.

## What it adds

- `hoop_dm_private.message_attachments` (photo/video/voice, moderation
  states pending/clean/held/rejected, voice ≤ 300s at the table level).
- `public.hoop_dm_send_media(conversation, message_id, body, reply_to_id,
  attachments jsonb)` — mirrors `hoop_dm_send` (pair lock, rate caps,
  idempotency on the caller message id, `blocked()` / `peer()` checks,
  pending-conversation rule, DM switch via `actor()`), plus media gates:
  42501 while `media_enabled=false`, 42501 for video while
  `media_video_enabled=false`, 22023 for voice > 300s and for photo
  renditions with a long edge > 2048px.
- Private bucket `hoop-dm-media` with `storage.objects` INSERT/SELECT/DELETE
  policies bound to the path grammar
  `<conversation_id>/<sender_id>/<attachment_id>/<file>`. SELECT additionally
  requires an attachment row in `moderation_state='clean'` and no block
  between the participants. No UPDATE policy, no anon policy.
- `public.hoop_dm_media_access(attachment_id)` — returns storage **paths
  only** (never URLs) after re-checking participation, block state,
  conversation existence and `moderation_state='clean'` at call time. The
  client mints the short-TTL signed URL from the returned path.
- Machine moderation pair `hoop_dm_private.claim_dm_media_scan` /
  `finish_dm_media_scan`, mirroring the Story pattern
  (`hoopcheck_story_inspection`): dedicated NOLOGIN role
  `hoopcheck_dm_machine_moderator`, singleton config default-off, single
  fenced claim with expiry, evidence SHA-256 required on finish. Held or
  rejected media is never accessible.
- Cleanup: `hoop_dm_private.purge_conversation_media(conversation_id)` and
  `hoop_dm_private.purge_account_media(user_id)` delete rows in-transaction
  and return the exact storage paths; the caller/worker deletes the storage
  objects from that receipt (Reel cleanup pattern).
  `public.hoop_dm_delete_message(id, for_everyone)` hides for-me (no paths)
  or, for the sender only, deletes for everyone and returns the paths.
- Realtime typing policies on `realtime.messages` for private topics
  `hoop-dm-typing:<conversation_id>` (guarded by an existence check so a
  plain-Postgres rehearsal without the realtime schema still passes).
  Writing requires the writer's `typing_visible`; reading requires the
  peer's.
- `public.hoop_dm_touch_presence()` — stamps `profiles.last_seen_at` for
  `auth.uid()` only, no-op if the last write was < 30s ago. Recording is
  unconditional; **visibility** stays gated at read time by
  `hoop_dm_peer_state`, which only surfaces `last_seen_at` when the peer's
  effective `presence_visible` is true (verified in the fixture).

## Design decision: media-only messages (empty body)

The DM-1 table CHECK on `messages.body` requires a non-blank body at INSERT
time, but attachments are inserted after the message in the same
transaction, so a plain CHECK cannot express "text OR ≥1 attachment". The
migration therefore:

1. relaxes the table CHECK to the 2000-char length bound only;
2. adds a `DEFERRABLE INITIALLY DEFERRED` constraint trigger that rejects,
   at COMMIT, any message with a blank body and zero attachments;
3. keeps `hoop_dm_send`'s in-function non-blank validation, so the text
   path can never create a blank body;
4. requires ≥1 attachment in `hoop_dm_send_media` when the body is blank.

Direct table writes are not a bypass: `hoop_dm_private` is revoked from all
client roles and its tables have RLS enabled with no client policies.

## Design decision: account-deletion wiring

The deletion orchestrator dispatches numbered worker steps
(`hoopcheck_deletion_private.worker_state.next_step`); there is no
self-service registry table this migration can append to without rewriting
applied deletion migrations, which this change must not do. It therefore
ships the provider in the shape the Reel cleanup bridge consumes:

- `hoop_dm_private.purge_account_media(user_id)` — owner-scoped purge
  returning exact authored storage paths;
- `hoop_dm_private.deletion_media_cleanup(owner_id)` — service-role-only
  wrapper (checks `auth.jwt()->>'role' = 'service_role'`).

**Registration candidate (for the deletion-orchestrator owner):** add a
worker step that, for the frozen owner, calls
`hoop_dm_private.deletion_media_cleanup(owner_id)` and deletes each
returned storage object from bucket `hoop-dm-media`, recording the returned
path list as the step receipt before confirming the step — exactly as the
Reel bridge records its cleanup receipt. No step number is claimed by this
migration.

## Verification

The PGlite fixture loads DM-1 (×3), DM-2 (×2) and this migration against
synthetic stubs and asserts: disabled-by-default refusals, video/voice/
rendition gates, media-only send, pending + non-participant access denial,
machine claim/finish, clean-only signed-delivery paths, storage policy
behavior, held-media inaccessibility, blocked send/access denial, typing
policy presence and `typing_visible` hiding, presence throttle and
`presence_visible` hiding, delete-for-everyone path receipt, and exact
account purge. See the PR for the verbatim run output.
