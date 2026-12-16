# Club branding preview

Approved claimholders on manager or club-admin accounts can choose a court-style preset, publish a short introduction, and add, replace or remove one cover shared by the official profile and fan page. The public projection never includes the claimant, moderation data, billing, or group membership. Profile name, directory affiliation, official logo and existing permissions remain separate.

The route and both clients default off. This PR does not apply a migration. First verify the directory-scoped Team HQ claim foundation and rehearse the review-only SQL against a disposable schema. Only then, in the protected isolated environment, use the existing OpenAI moderation credential and explicitly set `HOOPCHECK_CLUB_BRANDING_ACCEPTED`, `NEXT_PUBLIC_HOOPCHECK_CLUB_BRANDING` and `EXPO_PUBLIC_HOOPCHECK_CLUB_BRANDING` for the corresponding isolated surface. The server also requires `NEXT_PUBLIC_TEAM_HQ_DIRECTORY_ACCEPTED`. Do not enable any flag in production from this PR.

## Acceptance
- Use two different synthetic verified claimholders plus a role-only manager. Confirm the role-only account sees no editor; reject a different club or same UUID in another directory.
- On web and the unsigned native candidate, preview a JPEG and save. Check matched profile and fan page render the same cover in both themes, introductory text wraps, and official logo and links do not move.
- Confirm replacement or removal takes effect together with the new revision. Leave a second editor open and confirm it cannot overwrite the newer revision without refreshing.
- Test moderation refusal and outage without publishing. Removing an unchanged cover must still work if the moderation provider is offline. Verify exact support for current verified Apple and password sessions without widening staff or claim permissions.
- Confirm production retention and capacity separately: one normalized metadata-free JPEG per club capped at 96 KiB, no retained originals, and the row follows its approved claim on deletion. Replacing a cover caps active payload size; historical database backup retention is separate.
