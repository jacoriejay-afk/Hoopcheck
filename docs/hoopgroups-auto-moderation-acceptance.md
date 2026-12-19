# HoopGroups automatic text moderation: isolated acceptance

This candidate is not a production migration or scheduler. Existing group submissions
remain pending and owner moderation remains available until rollout. The separate role-only insert candidate must pass on the same schema first. The candidate SQL starts disabled
with an empty opt-in list. Its isolated runner is also disabled by default and rejects
every database origin except HoopCheck-PR17-Test. The run produces counters only.

Before an isolated run:

1. Verify the review-only SQL against the isolated target's actual group/profile/deletion
   The current hosted test project lacks group and channel visibility plus the reply fields used by the claims. Reconcile the existing private-access and replies packages first; do not apply this worker SQL to a mismatched schema.
   catalog and apply it to that target only. Confirm existing behavior for ordinary
   submissions, manual moderation, and blocked/private visibility. No production data.
2. Use a disposable public community and clearly synthetic posts. Explicitly allowlist
   only that community in the private scan settings, then enable the isolated database gate.
   Confirm both public and private test actors behave as intended.
3. Configure the existing repository's protected `hoopcheck-groups-isolated` environment
   with main-only access and an independent reviewer; enter only a test-project service
   credential and the existing approved moderation binding. Enable the dispatch variable
   for one exact reviewed main commit. No recurring schedule is installed.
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
