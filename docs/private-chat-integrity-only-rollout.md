# Private chat attachments without content classification

This source proposal implements file integrity checks for private attachments. It does not send private content to a moderation provider. It does not change public Feed, Reels or Stories moderation.

## Deployment prerequisites

- DM: reconcile the actual schema and emergency hold first. The new `dm_private_media_no_classification_review_only.sql` requires the immutable access candidate first, which is not installed in the inspected production schema. Both are review-only. Install only on the reviewed compatible baseline. It keeps media off, pins actual Storage object IDs and versions at message insertion, and checks membership, blocking, hidden messages and current object identity on reads. It does not fabricate a clean moderation verdict. The client media switch, server media switch and separate video switch remain explicit activation steps.
- Groups: `hoopchat_private_group_media_integrity_review_only.sql` is a guarded successor to the installed group media schema. Do not reinstall the original group text or media packages. Read-only production inspection found the group schema present, its media switch off, and no group media objects or rows. The first-party relay verifies uploaded bytes and finalizes the exact object version. Access remains scoped to current group members and visible messages. Group switches default off.
- Before any rollout, verify actual Storage upload/read semantics, signed participant and outsider denial, block/removal, version replacement, deletion/export and orphan cleanup. Confirm the group text and reporting prerequisites and installed client compatibility. Existing production flags and policies are unchanged by this source proposal.
- No production SQL, deployment, native build or provider calls are included.


## Qualification evidence and remaining release work

The isolated synthetic qualification exercised the reviewed DM and group SQL with
temporary guards limited to the fixture participants. The original Test schema
and flags were restored afterward, and the synthetic accounts and objects were
removed. No classifier, external provider, or production write was used.

| Check | Observed result |
| --- | --- |
| Direct messages | Photo, video, and voice upload, participant signing, byte readback, outsider and anonymous denial, replacement denial, and block denial passed. |
| Private groups | JPEG, MP4 audio, and PDF upload, exact object finalization, member readback, outsider and removed-member denial, and replacement denial passed. |
| Group relay | The Test check used a scoped temporary relay. It did not qualify the deployed first-party HTTP route or its production configuration. |
| Restoration | Both media gates were off, fixture accounts and objects were absent, and the modified function definitions matched their preimages. |

## Production preflight

The read-only production check found zero DM attachments, zero DM scans, zero
group media rows, and no objects in either private media bucket. The DM master
was enabled, the DM media gate was off, and the group media gate was off.
The separate DM video flag was on behind the disabled media gate.

The six source hashes and security-definer attributes pinned by
`dm_media_immutable_access_review_only.sql` matched production. The emergency
Storage hold was intact. The `capture_media_object` prerequisite was absent,
so the no-classification successor cannot be installed first. The Test
predecessor differed from production and its successful fixture does not
establish an exact production install.

## Release boundaries

- Obtain explicit authorization for the production SQL installation before
  applying the immutable-access predecessor and then the DM successor.
  Keep media flags disabled throughout. The predecessor preserves the emergency
  hold, and the successor replaces it with restrictive object policies.
- The group successor is separate. Its first-party route needs the intended
  project binding and server configuration. Confirm the installed client
  switches and deletion, export, and orphan cleanup coverage before enabling
  either surface. Keep video separately gated.
- Reconcile exact production postimages before changing client or server
  switches. Preserve participant checks, block and removal handling, and
  private Storage access.
- Reel Storage delivery and cleanup remain independently held. Existing
  source-only contracts do not prove provider identity, absence, current
  allowance, or compatible installed clients. No provider operation or
  spending is authorized by this record.

This record preserves observed qualification evidence for reuse. It is not
a production installation, activation, signed provider receipt, or iPhone
acceptance result.
