# Individual comment Checks and exact links: review only

The candidate adds comment Checks and exact comment lookup for existing HoopFeed (including Reel discussions on the same Feed threads), HoopGroups channel replies, standalone FanFeed comments, standard club Fan Group comments, and the separately gated scoped private Fan Group history. It does not change existing post Checks, visibility/expiry, reply relationships, publication/moderation, or channel membership. Hosted application is not authorized by this file.

- Read state: `<surface>_comment_check_state(p_post,p_comment_ids)` returns at most 100 visible input IDs as `{comment_id,total,checked}`. Invisible/missing targets are omitted. Mutation `<surface>_set_comment_check(p_post,p_comment,p_checked)` uses explicit desired state (idempotent), and returns matching state or no row when not allowed. `<surface>_exact_comment(p_post,p_comment)` returns at most one comment whose requested parent is visible in the same scope. Surfaces: `hoopfeed`, `hoopgroups`, `fanfeed`, `clubgroup`.
- The read role is non-login, non-owner of source relations, cannot bypass RLS, and inherits existing authenticated visibility. Review the exact target roles/ACLs/policies and exclusive use of a non-exposed private schema. Do not replace these checks with a service-role query. Feed mutation matches eligible Player Pro/Premium membership; FanFeed and club group mutation is fan-scoped, with existing group membership/published status remaining authoritative. No identities of other Check authors are returned; invisible blocked actors are not counted.
- The original review-only bundle must be evaluated against the current exact target schema, followed by authorized signed HTTP and iOS/Android link/reauthorization checks before client flags are enabled. Validate accepted-vs-held Reels and group scopes separately. Do not expose a fallback on grant, RLS, membership or moderation denial. No writes, workers or provider functions are activated by the client changes.
- Both relation edges are real foreign keys: physical removal of a comment or Check owner's profile cascades the owned reaction. Moderation/hiding expires access but does not erase unrelated authors' records. The review-only v5 account-export package adds an owner-scoped Check projection without disclosing other accounts’ identities or private comment content. Existing v4 behavior remains until that package passes isolated acceptance and is separately approved for rollout. Also verify erasure dependencies against actual finalizer and residual proof, not just this FK fixture.
- Offline disposable test: from repo root run `HOOPCHECK_DISPOSABLE_PGLITE_MODULE=/path/to/pinned/pglite/dist/index.js node scripts/test-comment-checks-isolated.mjs`; the run creates no hosted project. The fixture exercises four surfaces, owner/denial/private role, state retries, revoked login, and FK erasure. It does not replace target schema or signed transport proof.
# Comment Checks and direct sharing

A Check belongs to the comment, not the parent post. Switching a Check on or off must not affect reactions on the post or another comment. Share copies or sends an exact-comment link only; the recipient views the comment under their own account and the existing group, post, and moderation rules. A link is not an invitation or an access token.

## Private acceptance before enabling

Use two disposable accounts and a synthetic Feed post, a discussion, and a Team/Fan group post. Do not test against members' existing posts or change production data.

- Check and uncheck a top-level comment and a reply. Refresh and switch between web and native; confirm the check count, selected state, and parent-post count.
- Share a comment from each surface, including a Feed-backed Reel. With eligible access, open the link on web, iOS and Android. Confirm the correct post and comment, including a comment outside the initial page.
- Open the same URL as an account without access to a restricted group and after the comment has been withdrawn. Neither the link nor its preview should expose comment text or grant access.
- Switch accounts while a comment loads or a Check is saving. No selected state or restricted comment from the previous account should remain visible.
- Confirm behavior without the optional database package or with rollout disabled. Normal comments and replies must still work.

Required source checks do not prove on-device share-sheet or Universal Link behavior. Record iOS and Android results separately. Do not activate this feature in production or start a signed build as part of this review.

## Rollout controls

The web and native clients opt in separately through
`NEXT_PUBLIC_HOOPCHECK_COMMENT_ACTIONS` and `EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS`.
Keep both unset until the matching review-only database candidate has passed
isolated acceptance with the actual existing visibility policies. Do not apply a
review-only SQL file as part of a source merge. Include the new actor-owned Check
records in the reviewed privacy inventory before production enablement.

The legacy fan-feed URL redirects to HoopFeed. Scoped fan group history uses separate
`NEXT_PUBLIC_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED` and
`EXPO_PUBLIC_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED` flags in addition to its
existing scoped membership and history flags. The pinned, directory-qualified
club scope and active membership must be verified before an exact lookup. Test
both directory paths and the existing mapped and published history sources.
The scoped SQL rehearsal does not grant client use by itself. Validate the
exact reviewed target package and authorization before enabling any flag.
