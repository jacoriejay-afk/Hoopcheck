# Canonical follow consistency (source only)

Production readback on January 1, 2027: `hoopcheck_account_privacy_enabled()` and the policy latch both false; 8 existing player edges, 2 team edges, no universal account edges or mode/request records. Legacy Feed uses approved/unexpired rows, Pro/Premium/admin entitlement, mutual blocks and the existing author predicate. The new account graph must not be activated merely by a client change.

This source patch keeps legacy player/fan and team behavior default-off. The existing native follow-request flag allows canonical account edges in Following Feed and Reel discovery affinity; both operate only on already-authorized content. Reel discovery affinity cannot grant a playback URL. Canonical Connections preserves the actual projected role (including player cards for Fans) and links to the existing reauthorizing People card only when both feature flags are enabled. It does not grant Fans access to the restricted Players research route.

The accompanying terminal-ROLLBACK SQL candidate pins the observed Production author predicate and core helper ACLs/body hashes. Only after the existing account-privacy master flag is enabled does it permit an accepted canonical person edge; the existing mutual-block, self, staff, privacy-owner, RLS, membership, approved/status and expiry rules remain intact. It preserves the exact legacy role-matched path when the flag is false. No migration installation or activation is implied.

Release requirements remain:
- Existing `docs/follow-privacy-content-deployment-prerequisites.md` and `docs/social-people-discovery-prerequisites.md` controls: independently reviewed owner consent, historical public media and signed URL drain, privacy transitions and deletion/export safety, installed People disclosure and signed acceptance across roles.
- Account-follow-aware sharing (recipient pickers, signed API and atomic ancestry guard) remains separately held; current legacy role-restricted route must not be widened without all three paths reconciled together.
- Existing native Reel discovery ranking was not wired into the authorized catalog viewer. This patch corrects its relationship parser, not signed playback activation or new navigation. Storage Reel delivery and Story video budget gates remain held by Media. No duplicate Test runs, no new native build, OTA or deploy.
- Exclusive Test handoff from Account Deletion is required before any hosted qualification. Test schema may differ from the exact Production preimage; reconcile separately. No use of real accounts for qualification, new features, spending or weakening privacy safeguards.

Local source evidence: 13 targeted native assertions passed (legacy and canonical Feed, Reel affinity, Connections), and seven synthetic/offline author-predicate assertions passed (dark, accepted coach, outsider, both block directions, privacy veto, legacy player). This is not hosted qualification.
