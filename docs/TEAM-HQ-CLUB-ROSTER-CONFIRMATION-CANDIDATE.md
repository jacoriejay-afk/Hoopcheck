# Club roster confirmations — hold for review

This is a tested decision-layer candidate, not an installed ledger, data import, staff UI, private or public API, or new public roster. The retired Roster Research and recruiting openings are not being brought back. Team HQ’s existing held verified-affiliation reader, player review eligibility and Career Passport remain unchanged.

## Proposed behavior

- A player opts in to a particular active club in its exact men’s or women’s directory. A staff member with a fresh approved claim and the exact roster-management capability can confirm that request. Nobody can type another player into the roster or turn a club assertion into a verified Passport claim.
- A club can end a current entry for its own exact claim. The record stops appearing in the operational roster. No “cut,” transfer motive, sensitive evidence or private explanation is collected or shared. A transfer has two independent entries: the former club ends its own and the new club confirms the player’s own request.
- A player can withdraw their own current or pending entry, even after club authority disappears. Historical dates and verification are not written to the public profile. A correction or verified Passport claim continues through the existing independent verification process.

## Backend work required before mounting an affordance

- Production contains canonical player affiliations but does not contain the consented roster RPC/schema; the separate directory-scoped staff transaction/capability fence is still a candidate. Map the exact approved team claim and roster permission to the genuine authority source. Hold women’s operations until the exact women’s claim capability is proven; never fall back to the men’s team by UUID.
- Implement a private transaction with locked claim, player state and entry, unique operation receipt per actor/scope, one current/pending entry per player and club claim, bounded request expiry and audit, atomic revocation, bilateral block checks at admission and private current read. The pure policy is not a database permission check, rate limiter, or durable receipt.
- Design an authorized staff-only current projection and a player’s own pending/current/history management, including fresh user suspension, freeze and deletion checks. Ensure staff do not see private player history, reasons or evidence. Limit any audit retention with reviewed erasure/export rules; no public ratings or verification changes.
- Verify test databases and real signed staff/player sessions, concurrent claim withdrawal, block and player withdrawal, add/end idempotence, indistinguishable denial, same UUID in both directories, erase/export and iPhone/web flows before applying any migration or changing any flag.
