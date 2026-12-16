# HoopGroups automatic text moderation: isolated acceptance

This candidate is not a production migration or scheduler. Existing group submissions
remain pending and owner moderation remains available. The candidate SQL starts disabled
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
Automatic flagging leaves a post pending for existing human review. Automated
approval never stands in for reporting, blocking, takedowns or appeals.
