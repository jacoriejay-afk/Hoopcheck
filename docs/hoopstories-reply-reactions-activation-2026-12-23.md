# HoopStories replies + reactions — activation flip inventory (2026-12-23)

Status: PREPARED, NOT ACTIVE. Nothing in this note is in force until the
activation sequence at the bottom runs, in order, after (a) the isolated
acceptance pack's E6/E7 steps pass and (b) the production Stories chain is
installed (production install pack §2). The companion flip PR
(`feat/hoopstories-activation-flips-20261223`) carries only the source-hold
flips (§1 items 1–2, §2 item 1) plus the matching contract-test assertions;
everything else below is an environment or database step that a merge must
never perform by itself.

## 1. Story replies (DM-2 path only)

| # | Gate | Location | Now | Flip |
|---|------|----------|-----|------|
| 1 | Mobile source hold `signedNativeStoryRepliesAccepted` | `apps/mobile/components/PrivateStoryReplyComposer.tsx` | `false` | `true` (flip PR) |
| 2 | Web source hold `signedWebStoryRepliesAccepted` | `components/HoopFeedStoryReplyComposer.tsx` (PR #1771) | `false` | `true` (flip PR) |
| 3 | Mobile env flag `EXPO_PUBLIC_HOOPCHECK_STORY_PRIVATE_REPLIES_ENABLED` | EAS build env | unset (off) | `"true"` in the activation build only |
| 4 | Web env flag `NEXT_PUBLIC_HOOPCHECK_STORY_PRIVATE_REPLIES_ENABLED` | Vercel Production | unset (off) | `"true"`, then redeploy |
| 5 | DB EXECUTE grant on the reply RPC | target database | revoked from all roles | activation-step SQL below |
| 6 | DM-2 master switch `hoop_dm_private.config.enabled` | target database | `true` in production (Dec 22) | no change; the RPC's `actor()` enforces it |

Item 5, exact statement (authenticated only; anon stays revoked):

```sql
GRANT EXECUTE ON FUNCTION public.reply_to_story_via_accepted_hoopchat(uuid,uuid,uuid,text) TO authenticated;
-- kill switch:
REVOKE EXECUTE ON FUNCTION public.reply_to_story_via_accepted_hoopchat(uuid,uuid,uuid,text) FROM authenticated;
-- readback (expect t / f):
SELECT has_function_privilege('authenticated','public.reply_to_story_via_accepted_hoopchat(uuid,uuid,uuid,text)','EXECUTE');
SELECT has_function_privilege('anon','public.reply_to_story_via_accepted_hoopchat(uuid,uuid,uuid,text)','EXECUTE');
```

**Placement decision — activation step, NOT a migration.** Migration
`20261222120900` deliberately ships the RPC revoked from PUBLIC, anon,
authenticated and service_role, and its header records why: enablement only
after isolated acceptance plus a separate production authorization. A
migration would grant at install time in every environment the chain
replays into, defeating that posture. Repo convention agrees: every
Dec 22–23 activation (DM-1 config, DM-media config flips, Reels config
flips and env gates) ran as a discrete, read-back-verified step in an
install/activation pack, while migrations ship disabled. The grant is
environment-specific and reversible with the one-line REVOKE above; a
migration is neither. It therefore belongs in the isolated acceptance
pack (new Step D item, before E7 — E7 exercises the RPC through the API
with a test session, which is impossible while the grant is revoked) and
in the production install pack §4 fenced activation.

Correction to the isolated acceptance pack: its Step B readback expects
`auth_exec = t` immediately after installing file #10. That contradicts
the migration; the verified live value after the Dec 23 isolated install
is `auth_exec = false`. Read the Step B expectation as `f`; `t` is
expected only after this section's grant runs.

## 2. Story reactions

| # | Gate | Location | Now | Flip |
|---|------|----------|-----|------|
| 1 | Mobile source hold `signedStoryReactionsAccepted` | `apps/mobile/components/StoryReactionBar.tsx` | `false` | `true` (flip PR) |
| 2 | Mobile env flag `EXPO_PUBLIC_HOOPCHECK_STORY_PRIVATE_REACTIONS_ENABLED` | EAS build env | unset (off) | `"true"` in the activation build only |
| 3 | Web env flag `NEXT_PUBLIC_HOOPCHECK_STORY_PRIVATE_REACTIONS_ENABLED` | Vercel Production | unset (off) | no web effect yet — see note |
| 4 | DB grants (private schema) | target database | revoked from all roles | activation-step SQL below |
| 5 | Supabase API schema exposure for `private` | project API settings | unverified | verify in isolated at E6; see note |

Note on item 3: the flag exists in `lib/hoopfeed/private-story-reactions.ts`
but no web component consumes it — there is no web reaction bar. Flipping
the web flag alone exposes nothing; a web reactions surface is a separate
mount task, not part of this activation.

Item 4, exact statements. Migration `20261223120100` revokes everything.
`story_reaction_viewer` is SECURITY INVOKER and reads/writes
`private.story_reactions` under the `story_reactions_own_rows` RLS policy
(`viewer_id = auth.uid()`), so the table grant is required as well;
reactions are insert/delete only, so no UPDATE grant:

```sql
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.story_reaction_viewer(uuid,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION private.story_reaction_author_counts(uuid) TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE private.story_reactions TO authenticated;
-- kill switch (reverse order):
REVOKE SELECT, INSERT, DELETE ON TABLE private.story_reactions FROM authenticated;
REVOKE EXECUTE ON FUNCTION private.story_reaction_author_counts(uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION private.story_reaction_viewer(uuid,text,boolean) FROM authenticated;
REVOKE USAGE ON SCHEMA private FROM authenticated;
```

Item 5: the client calls the functions through PostgREST
(`client.schema("private").rpc(...)`). If `private` is not in the project's
API "Exposed schemas" setting, every call fails regardless of grants. This
is a dashboard/API configuration item — not SQL, not a migration. Verify
it in the isolated project during the E6 rehearsal; do not assume it for
production.

## 3. Activation sequence (both surfaces)

1. Isolated: run §1 item 5 and §2 item 4 grants → merge the flip PR
   (source holds) → set the isolated build/web env flags → run pack
   Steps E6 (reactions) and E7 (replies) with their readbacks.
2. Production: install the full Stories chain (production pack §2) →
   grants → Vercel flag + redeploy for web; env flags ride the next
   native build for mobile → privilege readbacks (t for authenticated,
   f for anon, on all three functions).
3. Kill switches, any time: the REVOKEs above, env flags off, and revert
   of the flip PR for the source holds. Each layer independently closes
   the surface.
