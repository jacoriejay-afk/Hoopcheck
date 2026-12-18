# Premium Fan co-moderation: release hold
Status: authorization candidate only. No new invitation, grant, or permission is enabled by the Fan Group interface changes.

## Existing boundary
- Club Branding uses the exact club directory and ID. An approved club claimant can edit the cover, intro, and court style through the existing server authorization. The official crest and verified details remain separate.
- Legacy web has a co-moderator action. Its service-role write checks Fan account type and current group membership, but does not verify Premium or bind the write transaction to the issuing claim. Do not use it for this rollout or label it Premium-only. Preserve existing co-moderators under their existing policy until explicit migration/review; never copy their grants to the new scoped role automatically.
- The separate scoped identity and moderation packages are rehearsal-only. Their private co-moderator table checks group membership and issuing claim in several paths, but not active Premium consistently. Installing only a grant check would leave downgrade and expiry paths open. There must be no fallback to the legacy or Team HQ staff paths.

## Smallest safe rollout
1. Activate only after acceptance of the existing exact directory, club, and group identity and membership prerequisites. Begin behind default-off server and client gates. A user-scoped operation may accept the exact group tuple and one opaque member ID, but never a claimed actor, tier, moderator type, or storage locator from the client.
2. In one transaction, recheck the verified current session, MFA, active club, exact approved Team HQ manager claim, and current ordinary target membership in that group. Separate grant from revoke; default-deny staff, other clubs, and fan co-moderators from managing grants. Require target account type Fan, normal/eligible profile, and verified unexpired Premium in the canonical `public.membership_entitlements` ledger. Do not use a client flag or legacy subscription row as proof.
3. Bind the assignment to the exact group, directory, target, and issuing claim. Recheck current target membership, Fan role, active Premium, inviting owner's current approved claim, and active verified session on **every** privileged group read/action. Leave, removal, expiry, downgrade, role change, claim loss, deletion, suspension, or explicit owner revocation must immediately remove effective authority. Provide idempotent owner-only revocation without requiring the target to remain eligible. Preserve separate platform moderation for emergencies, without treating its older grant as Premium proof.
4. Expose only reviewed group moderator capabilities such as reviewing, pinning, or removing group content. No branding edit, club roster, Team HQ, fixtures, billing, legal access, staff, or ability to appoint another moderator. Preserve existing content safety and privacy gates. Audit grant, revoke, and privileged outcomes with only actor, target, exact scope, action, time, and result; apply existing export/erasure rules.
5. Add the owner controls and moderator indication only when the exact capability is confirmed by the server. A subscriber badge by itself is not proof of authority.

## Required isolated proof
- Approved owner versus unapproved manager, another club's owner, delegated staff, co-moderator, and stale or wrong-account session.
- Exact men's/women's club and group boundary, including same identifiers in a different directory if a fixture can model it.
- Joined active Premium Fan versus Free, Pro, expired, downgraded, non-Fan, unjoined, suspended, or deleted target.
- Race claim withdrawal, group leave, subscription downgrade, and revocation against grant and a privileged write; no operation after loss of permission.
- Duplicate grant and revoke behavior, loss of issuer claim, no implicit restoration, no peer or owner removal, no inherited legacy or staff access, and no Team HQ or roster read/write.
- Signed web and native rollout-gated manager/member entry points, current moderator eligibility on every action, and audit/export/erasure retention. No production activation from this document.
