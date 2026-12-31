# Private chat attachments without content classification

This source proposal implements file integrity checks for private attachments. It does not send private content to a moderation provider. It does not change public Feed, Reels or Stories moderation.

## Deployment prerequisites

- DM: reconcile the actual schema and emergency hold first. The new `dm_private_media_no_classification_review_only.sql` requires the immutable access candidate first, which is not installed in the inspected production schema. Both are review-only. Install only on the reviewed compatible baseline. It keeps media off, pins actual Storage object IDs and versions at message insertion, and checks membership, blocking, hidden messages and current object identity on reads. It does not fabricate a clean moderation verdict. The client media switch, server media switch and separate video switch remain explicit activation steps.
- Groups: `hoopchat_private_group_media_integrity_review_only.sql` is a guarded successor to the installed group media schema. Do not reinstall the original group text or media packages. Read-only production inspection found the group schema present, its media switch off, and no group media objects or rows. The first-party relay verifies uploaded bytes and finalizes the exact object version. Access remains scoped to current group members and visible messages. Group switches default off.
- Before any rollout, verify actual Storage upload/read semantics, signed participant and outsider denial, block/removal, version replacement, deletion/export and orphan cleanup. Confirm the group text and reporting prerequisites and installed client compatibility. Existing production flags and policies are unchanged by this source proposal.
- No production SQL, deployment, native build or provider calls are included.
