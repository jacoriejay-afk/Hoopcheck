# HoopGroups automatic text moderation: isolated acceptance

This candidate is not a production migration or scheduler. Existing group submissions
remain pending and owner moderation remains available until rollout. The separate role-only insert candidate must pass on the same schema first. The candidate SQL starts disabled
with an empty opt-in list. Its isolated runner is also disabled by default and rejects
every database origin except the replacement HoopCheck-Isolated-Acceptance (`oibsppyngtbfaitlxlvl`), and requires the explicit replacement-project acknowledgement. It no longer accepts the inactive HoopCheck-PR17-Test. The run produces counters only.

Before an isolated run:

1. Verify the review-only SQL against the isolated target's actual group/profile/deletion catalog and apply it to that target only. The replacement currently lacks the group and channel tables and the scan RPCs; reconstruct and verify the complete approved group/private-access/replies baseline first, not just the shape used by a fixture. Confirm existing behavior for ordinary
   submissions, manual moderation, and blocked/private visibility. No production data.
2. Use a disposable public community and clearly synthetic posts. Explicitly allowlist
   only that community in the private scan settings, then enable the isolated database gate.
   Confirm both public and private test actors behave as intended.
3. Configure the existing repository's protected `hoopcheck-groups-isolated` environment
   with main-only access and an independent reviewer; enter only the replacement test-project service
   credential and the existing approved moderation binding. Enable the dispatch variable
   for one exact reviewed main commit, and `HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF=oibsppyngtbfaitlxlvl` only after acceptance. No recurring schedule is installed.
4. Confirm eligible text can be approved with one system event; flagged text, provider
   errors, changed sessions/scope, and private/attachment/reply posts stay nonpublic.
   Turn off the two execution gates and remove only the disposable test fixtures.

Do not point this runner at production or send private group text to a provider.
An explicit flagged result rejects the exact scanned post; errors, private scope, missing results or digest drift never publish. Automated approval never stands in for reporting, blocking, takedowns or appeals. Before production rollout, provide an author-only receipt for rejected posts while keeping moderation metadata private.


## Role groups, composer, and launch boundary

- Players, Fans, Coaches, and the Agents/Scouts group use their matching account type to post and reply. Membership/access remains required. World Basketball and Women’s Hoops are topical groups open to their existing approved members; do not infer a gender or allow staff to bypass a role group.
- Web and iPhone offer plain-text emoji, bullets, and section breaks. The existing 1,200-character limit, signed receipt, retry and moderation stay in place.
- The disposable allowlisted public-text worker approves clean content and rejects an explicit flag. It remains opt-in and scheduled nowhere. Existing private channels, replies that are excluded from the worker, and attachments are not eligible for automatic approval in this candidate. Never send private group text to an external moderation service.
- Ordinary HoopGroups cannot attach photos yet. Implement private staging and membership-bound reads tied to exact channel and author, validated image/content moderation, cleanup on withdrawal and account erasure, and owner-only status before making an upload control available. Do not reuse the separate Team Fan Groups or HoopFeed upload endpoint.
- Do not apply review-only SQL on production as part of a source merge. Verify old-client writes, current role, reporting/blocking and the signed permission matrix in an authorized isolated environment before changing release configuration.

**2026-12-20 isolated rehearsal:** Read-only production catalog confirmed two pending group posts, absent role helper and absent scan RPCs. The exact existing role and text-scan candidates passed a rollback-only real PostgreSQL rehearsal on the replacement, using reconstructed group/role schema (41 production constraints and 28 production policy expressions), actual installed auth/session/MFA helper functions with synthetic JWT claims, and nine synthetic accounts. Default-off, role mismatch/member denial, public clean approval and flagged rejection, private/reply/link/frozen exclusions, digest mismatch, duplicate receipt, and revoked membership were asserted; all test users, tables and candidate schemas were absent after rollback. The group-alert/default/reply triggers and full production schema were not reproduced, and no actual Auth-issued HTTP token, provider call or device was exercised. This is not authorization for production application or auto-publication; verify those missing boundaries and the author-only rejection receipt first.
