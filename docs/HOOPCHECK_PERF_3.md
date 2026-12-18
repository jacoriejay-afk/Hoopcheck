# PERF-3: Mobile directory loading

This change does not deploy or enable anything on the website. It adds no dependencies, server changes, storage buckets, or production flags.

- Existing team directory and unified-search results warm the same team detail request on touch-down. Player links in the player directory, unified search, and eligible Feed identity panel can join one in-flight, role-checked profile request. Completed protected player responses cannot serve later opens.
- Native revisits can paint previously viewed public team data while the server refreshes it. Public team list/search entries expire after 24 hours and public team detail after one hour; older eligible data is labeled with its last updated time. Missing offline data gets a branded retry state. One speculative read per handoff, validated account/session keys, asynchronous disk writes, 512 KB entry cap, 50 MB upper budget, group LRU, and purge on sign-out/account change. A platform storage quota can be smaller than the upper budget.
- On foreground, the existing team directory root request is eligible for warming. Existing verified own-profile bootstrap can warm the signed-in player's own profile without persisting it. The canonical current club ID from a unique verified self-affiliation can warm public team data; a free-form team name is never resolved speculatively.
- No protected player directory/profile or review payload, feed, entitlement, auth state, message, fixture, or score is persisted by PERF-3. Review visibility and all mutation endpoints remain live. No mutation queue or simulated success.

## Release conditions not met by this PR

The existing native PlayerAccess guard and cold-start security/AppLock require a live session/role. The player-detail RPC can return players-only fields, and the approved roster projection exposes affiliation/name rather than a player profile ID. Those limitations prevent the requested airplane-mode **player** profile path and roster-member summary warming; do not weaken the guard or treat affiliation IDs as player IDs. A separately approved public-only identity/offline entry path would need to preserve existing account and privacy rules. The device acceptance script must not be marked passed on the strength of automated cache tests.

On the exact candidate, test a throttled team card touch/release against a cold tap, and confirm the same payload has no duplicate query. With an already unlocked session, verify public team revisits, offline missing state, failure on writes without a connection, and no prior account cache after switching. Verify fresh review permissions after reconnect. Record device timings separately from automated evidence.
