# Private chat attachments without content classification

Private attachments use file integrity checks without sending private content to a
moderation provider. Public Feed, Reels and Stories moderation remains separate.

## Isolated qualification

The synthetic qualification exercised the reviewed DM and group SQL with
temporary participant-specific guards. Test schema and flags were restored,
and synthetic accounts and objects were removed. No classifier, external
media provider, or production write was used for that qualification.

| Check | Observed result |
| --- | --- |
| Direct messages | Photo, video and voice upload, participant signing, byte readback, outsider and anonymous denial, replacement denial, and block denial passed. |
| Private groups | JPEG, MP4 audio and PDF upload, exact object finalization, member readback, outsider and removed-member denial, and replacement denial passed. |
| Group relay | The Test check used a scoped temporary relay. It did not qualify the deployed first-party HTTP route or its production configuration. |
| Restoration | Both media gates were off, fixture accounts and objects were absent, and the modified function definitions matched their preimages. |

## Production installation

The approved SQL-only installation completed on 2026-12-31. The source blobs
and recorded migration versions are listed below.

| Candidate | Source blob | Migration version |
| --- | --- | --- |
| `dm_media_immutable_access_review_only.sql` | `836b7429cd45e004374107a897f2fe712bcbe01d` | `20261231173744` |
| `dm_private_media_no_classification_review_only.sql` | `a55138f7a18b444e2cb93126152d4bc10a35621c` | `20261231173810` |
| `hoopchat_private_group_media_integrity_review_only.sql` | `a7df68a4e3e8f667402c65f0b55d51182fd927b9` | `20261231173836` |

The immutable-access predecessor preserved the emergency hold. The DM
successor replaced it with five restrictive policies and installed two
attachment identity triggers. The binding table has RLS enabled. The group
successor added object-version binding and service-only finalization.
Post-install readback confirmed both private buckets remain private, with zero
DM attachments, group media rows and bucket objects. Both media master gates
remain off. The pre-existing DM video flag is on behind the disabled master gate.

## Remaining release boundaries

- Verify the first-party group relay's intended project binding and server
  configuration. The temporary Test relay cannot establish that production
  configuration.
- Confirm installed client compatibility and deletion, export and orphan
  cleanup coverage before enabling either surface. Keep video separately gated.
- Reconcile exact production postimages before changing client or server
  switches. Preserve participant checks, block and removal handling, and
  private Storage access.
- Reel Storage delivery and cleanup remain independently held. Existing
  source-only contracts do not prove provider identity, absence, current
  allowance or compatible installed clients. No provider operation or
  spending is authorized by this record.

The installation did not activate media, deploy the web app, build or submit
an iPhone app, or publish an OTA update. This record supplies no signed
provider receipt or iPhone acceptance result.
