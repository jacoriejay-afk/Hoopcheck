# HoopCheck tagging and group credits — separate review candidate

This work is stacked on the Build 28 source for code reuse. It must not change that release's head, settings, deployment, or signed-build gate. Proposed backend tables, if present, are review-only; don't install them on production from this branch. No UI should distinguish a merely planned capability from an active one by showing a button that cannot complete its action.

## Three surfaces, one consent rule

| Surface | Tagging | Collaboration |
| --- | --- | --- |
| HoopFeed | The existing account-scoped verified-people search and tag controls. Accepted tags stay separate from author attribution. | Put accepted co-authors by the post author, not behind the management menu. |
| HoopGroups | Only people the viewer can already resolve in the exact group and channel, with membership still current. A typed handle isn't proof of identity. | Group Credits: one compact “With” line below the author after a co-author accepts. Group and channel visibility are unchanged. |
| Fan Groups | Stay within the exact club directory, club, and fan group. No cross-club suggestions, roles, or posted-on-behalf-of label. | A supporter can accept credit for a post without acquiring club, moderator, or Team HQ privileges. |

A tag and a co-author credit are different. A tag can identify someone after consent without listing them as an author. A collaboration invitation is only credit: existing authorship, publishing and moderation authorities, analytics, notifications, and tier access are unchanged.

## Entry and state

1. From the author’s existing post actions, show a tag/collaboration control only when the current server capability allows it. The scoped picker must never enumerate accounts from another group/channel, directory, or club, and must not expose raw profile identifiers.
2. The recipient sees a pending invitation only in their existing authorized view of that post. Before acceptance, never show their name in credits, the public post, a preview, or an alert that can leave the group.
3. Accept, decline, or remove with a distinct confirmation result; do not infer success from an optimistic local row. Recheck visibility, active membership, privacy, blocks, moderation, actor and exact post scope on each operation and read. Show “With” only for accepted collaboration credit; render an ordinary post when there are no eligible accepted collaborators.
4. A removed credit, account switch, block, group leave, or lost post access must not leave names or an actionable invitation in stale list/cache state. A post disappearing is not an instruction to expose its former participants.

## Essential acceptance before enabling

- Signed author, intended recipient, same-group viewer, non-member, and different-group viewer, with the other public/private scopes held unless specifically accepted.
- Membership/visibility loss before listing, accepting, and reading; account change mid-flight; post removal; muted/suspended member; both directions of block; duplicate invite and retry; acceptance by the wrong account; revocation.
- Same identifiers in different team directories never cross-resolve. No draft content, tag list, post link, or invitation is newly readable outside the existing group; no access, publishing, financial, or moderation permissions change.
- Web/native exact post and existing author presentation, labels legible at larger text sizes, no clickable placeholders for held flows, and no production writes solely to perform acceptance.

### Held read integration

The HoopGroups draft contains an ungranted database projection and an unrouted, caller-bearer-only reader. Fan Groups has optional, scope-checked credit rendering in the existing signed history contract, hardcoded off. These adapters deliberately expose neither an invite authoring UI, inbox nor a production endpoint. Before enabling: install only approved schema after actual-schema review; integrate account export and erasure; complete server-owned member picking, invitation and revocation; and verify signed web and iPhone access/consent across the exact group or club. Synthetic tests are not production acceptance.


### Signed invite and consent candidate

- HoopGroups uses /api/hoopgroups/credits. A signed author can propose a tag or credit for an already-eligible member in the exact space, channel and post. GET returns the recipient’s eligible pending items only; accepting or declining uses the opaque invitation token. The transaction rechecks access; it cannot reinterpret a stale invitation as consent after membership, block or post changes.
- Fan Groups uses /api/team-hq/fan-group-credits. The same invitation lifecycle is scoped to the exact directory, club, group and post. The recipient-only GET shows no raw account IDs. Only existing authorized parties can revoke the credit; this grants nobody club or moderation authority.
- Both clients pin the signed-in account and exact active view, never replay ambiguous writes, and display a state change only for an exact server confirmation. They do not expose an unaccepted credit in public post content.
- These are held source paths. The client acceptance switch remains false; there is no mounted action or expanded identity picker. SQL is review-only and does not grant browser roles access. Public rollout requires an approved scoped picker/inbox mount, applied and reviewed signed RPC grant boundaries, actual-schema account export/erasure, and two signed web and iPhone accounts to verify the full invite → accept → revoke flow.
