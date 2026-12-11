# Platform Parity Matrix — ER-1 (2026-12-10)

Evidence standard: a surface counts as parity only when native code on this
branch implements the same user-facing capability against the same server
contract as web. "Web-only by design" is recorded explicitly, never silently.
Native = the Expo app (iOS + Android share one codebase; platform-specific
rows are marked).

| Surface | Web | Native | Status / evidence |
|---|---|---|---|
| Team directory + profile | /teams, /teams/[id] | teams.tsx, teams/[id].tsx | Parity |
| Women's team directory + profile | /womens, /womens/[id] | womens.tsx, womens/[id].tsx | Parity |
| League directory + profile | /leagues | leagues.tsx, leagues/[id].tsx | Parity |
| Player directory + public profile | /players | players.tsx, players/[id].tsx | Parity |
| Coach directory + profile + reviews read | /coaches | coaches.tsx, coaches/[id].tsx | Parity |
| **Coach review WRITE** | /coaches/[id]/review | coaches/[id]/review.tsx (BD-5, this phase) | **Parity — closed this phase.** Same POST /api/reviews contract, same five ratings, canWrite gate via /api/review-access entityType=coach |
| Team review write | /teams/[id]/review | teams/[id]/review.tsx | Parity |
| Agents & scouts directory + showcase detail | /agents, /agents/[id] | account/network.tsx (kind=agents) + publicNetwork.ts; /agents deep links map here | Parity |
| **Agent Studio (own showcase)** | /agent-studio | account/agent-studio.tsx + agentStudio.ts (BD-6, this phase) | **Parity — closed this phase.** Same /api/network/agent-studio GET/PUT contract |
| **Agents HQ hub** | /agents-hq | account/agents-hq.tsx (BD-6, this phase) | **Parity — closed this phase.** All six destinations are native surfaces |
| Creator Studio | /creator-studio | account/creator-studio.tsx (BA-5) | Parity |
| Creator directory | /creators | account/network.tsx (kind=creators) | Parity |
| Ambassador HQ | /account (ambassador) | account/ambassador-hq.tsx | Parity |
| Team HQ (claims, roster, staff) | Team HQ web | account/team-hq.tsx + workspace screens | Parity for shipped scope; women's Team HQ authorization is Phase 19 scope on this branch |
| HoopFeed (post/comment/Check) | /feed | feed.tsx + feed components | Parity (Pro/Premium read gate preserved both platforms) |
| HoopGroups / fan groups | Fan groups web | fan-group screens + group identity (SP-3 UUID path flag-off, this phase) | Parity; UUID identity migration flag-off until SP-3 verification |
| HoopChat (courtside chat) | HoopChat web | hoopchat screens | Parity for text; **SP-4 additions this phase:** typing indicators, attachments, voice — flag-off; attachment display in history is label-level and no moderator queue UI exists yet (server-side status only) — recorded gap, flag stays off |
| Live Game Hub (fixtures/finals, chats, predictions) | LIVE-2 web | live-games screens | Parity under LIVE-2 rules (nothing labelled LIVE unless <5 min fresh) |
| Player Market | /players market surfaces | player-market screens | Parity (API-level; the v3.3 visibility fix is server-side, applied in production under separate authorization) |
| Passport + sharing | Passport web | passport screens + passportSharing.ts; **AT-3 share links this phase** (opaque expiring tokens, verified-entries-only, logged revocation; flag-off) | Parity incl. AT-3 behind flag |
| Watchlist | web | watchlist screens | Parity |
| Connections / follow | /connections | account/connections.tsx | Parity |
| Account verification center | web | native verification screens | Parity |
| Membership purchase — iOS | n/a (StoreKit) | StoreKit via existing IAP path | Parity (ASC catalog verified) |
| Membership purchase — Android | n/a (Play Billing) | ER-2 production billing code this phase: bridge, coordinator/journal, server verification client, fail-closed production gates | **Code parity; acceptance external** — Play Console products, service account, license testers are owner steps; /api/mobile/play/runtime/* routes and play_* claim tables do not exist yet, so production reconcile wiring is the named residue (docs/er2-android-acceptance-track-2026-12-10.md) |
| Season windows (live/upcoming/roster/current team) | SEASON-1 surfaces | BD-4 derivation (this phase): SQL derive-only view/functions + TS mirrors both platforms, advisory flag | Parity of derivation logic; surfaces consume it behind HOOPCHECK_SEASON_DERIVATION_ENABLED |
| Directory data ingestion | server | BD-4/BI-3 server-side: Wikidata connector (flag-off), Eurobasket adapter (flag-off, mapping only) | Server-only by design; no platform surface |
| Admin moderation (agent reviews, review moderation center) | /admin/* | — | **Web-only by design** (operator tooling; not a user surface) |
| Scam alerts / safety | /scam-alerts | account/network.tsx (kind=safety) | Parity |

## Parity sign-off checklist (acceptance — NOT code)

Sign-off requires signed-device evidence per surface on the release build;
CI green is not sign-off. Each item: ☐ unchecked until evidenced.

- ☐ Coach review write completes end-to-end on a signed device (submit → moderation queue → approved review visible), iOS and Android
- ☐ Agent Studio save/publish cycle on a signed device with an agent test account; showcase appears in the native directory and on web
- ☐ Agents HQ cards route correctly on device for agent and scout test accounts; non-agent accounts see the gate message
- ☐ SP-4 typing/attachments/voice verified on two devices before any flag enablement; moderator queue surface exists before attachments flag-on
- ☐ AT-3 share link opens the public verified-only view in a signed-out browser; revocation takes effect immediately and is logged
- ☐ ER-2 sandbox purchase → verify → entitlement on Android test track; production gates remain closed until the acceptance track's owner steps complete
- ☐ BD-4 derivation spot-checked against three leagues' known season boundaries before the advisory flag is enabled anywhere
- ☐ Full-matrix regression pass on the release candidate build (both platforms, both themes)
