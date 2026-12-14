# FEATURE-PARITY-1 — recovery register (review only)

Audit baseline: 38abf8b460d101239a0b7a1aa5dea26cc125ea79. Separate from design PR #1251; reconcile only after exact-head CI. No production deploy, EAS, provider calls, SQL or feature activation.

| Area | Source finding | Completion gate |
| --- | --- | --- |
| VERIFY-2 | Native entry added for existing player/coach verification website; separate browser authentication | iOS/Android browser login and correct-account test; test-mode ID + selfie, cancellation/status/retry, professional evidence review, provider authorization, no secret transfer. Full native status/SDK flow remains separate. |
| PASSPORT-2 | Owner-only PDF preview/share exists; private career claims gated | Confirm existing entitlements, private career stops and country stamps, historical team claim, owner/nonowner, PDF cancellation; implement missing interactive parity without duplicate tables. |
| NATIVE-2 | Arena check-in, travel mode, highlight camera, verification video false | Implement end-to-end permissions, storage, moderation, retention and location consent; verify physical-device flows before enabling. |
| COURTSIDE | Box scores, achievements, highlight collection, group member directory, current roster disabled; career stats/roster history candidate | Verify real licensed/authorized data, privacy and no fabricated stats; role-scoped UI, empty/recovery states. |
| MARKET | Navigation release flag false | Actual schema rehearsal and deletion prerequisites, role and notification acceptance, owner/recruiter runtime and release approval. |
| STORIES/REELS | Photo defaults off; video publication restricted | Verify visual/audio moderation, expiry, private storage, share-chain checks, physical capture/playback. |
| TRUST/WATCHLIST | History/model disabled by default; advanced watchlist deferred | Reconcile actual schema/rollback, notification deduplication, legacy settings and provider checks. |
| DISCOVERY-2 | Role hubs and owner/ambassador screens exist; full native parity unverified | Compare web/native inventory for Player, Fan, Coach, Agent/Scout, Manager, Owner, Ambassador and Creator; all eligible routes reachable. |
| CORE | Live Games, Feed, Groups, Chat, HoopBot, support, privacy, subscription and push | Physical signed device and provider acceptance across role/tier matrix; no claims from CI alone. |

Do not flip flags to make a checklist green. Record evidence per feature: web/iOS/Android route, role/tier, real data source, feature flag, test, signed-device result, release decision. Track pending work rather than pretending a navigation bridge is native ID scanning.

## Recovery increment 2
- Carry forward exact glob 14.0.6 security-repair package blobs from #1250 commit 63fd214a; previous blobs matched the pre-fix parent exactly. Fresh install/audit remains mandatory.
- Add country stamps from existing, authorized career records only. Keep the roster/career feature gate unchanged; no new reads, exports or implied travel/identity proof. Add player/coach verification and player Pre-Sign navigation to their role HQs.
- No activation or production change. Actual provider, historical career backend and signed device acceptance remain open.

## VERIFY-2 status synchronization (stacked candidate)
- Add explicit native status check for the current player/coach via the existing authenticated identity GET endpoint. This GET may synchronize provider-confirmed status server-side; it is not a read-only database probe. No provider session creation, direct badge writes, identity document collection, or token forwarding to the browser.
- Fail closed on invalid status, mismatched session, rejected response, timeout or cancellation. No automatic provider polling.
- Separate branch preserves #1252's exact-head runtime acceptance; test-mode provider and signed physical device checks still required. Production settings and release flags remain unchanged.

## PASSPORT-2 private verified journey increment
- Native career history now summarizes verified club-season claims and country stamps from the existing authenticated private response, deduplicating club identities and club-season records, excluding pending/rejected/revoked rows and labeling partial or unresolved data. Profile and Verification Center link to existing claim intake only when the original native career flag is enabled.
- Existing API supports adding pending claims and missing-club requests, not editing verified records. No new write contract, no public projection, no private PDF export, no schema change or gate activation. Correction/editing of verified records requires separately reviewed owner/moderator policy and actual-schema tests.

## NATIVE-2 manual Travel Mode candidate
- Adds opt-in manual country preference settings using the existing owner-only RLS table. No GPS, background location, travel history, profile location change or automatic directory filter. Disabling clears the selected country. The original NATIVE2_ENABLED.travelMode remains false; screen and settings entry both enforce it.
- Verify actual-baseline table/grants, authenticated same-owner read/upsert and cross-owner denial, offline/stale-session behavior, and signed device controls before activation. Location-assisted selection and country-based discovery are not included in this candidate.

## Travel discovery and navigation repair
- Added an explicit country-specific public team/league directory view to manual Travel Mode using existing exact-country directory queries and country-label scans. Users select men's or women's teams/leagues, then an actual matching catalog label if multiple exist; no inferred location, private account data, player search, automatic filtering, or fabricated countries. Pagination uses existing page sizes. Existing travel hold remains false. Foreground location-assisted selection and actual-schema/device validation are outstanding.
- Include existing Pre-Sign Check route in signed-in navigation guard so the recovered Player HQ shortcut is not redirected. Destination authorization remains unchanged.

## NATIVE-2 private capture candidate
- Reuses the existing opt-in native camera for a video-only capture flow for authenticated player accounts. Both highlight and verification-video flags remain OFF. Captures are app-cache MP4/MOV only, bounded by existing 60s/50MB controls; local preview, discard, repeat capture, background/route/account-change cleanup. No media is uploaded, approved, exported or published. The highlight preview is expressly unbranded; baked watermark/end-card processing and verified export are outstanding. Verification video capture is not submission or identity approval; trusted request-bound upload, review access, expiry/orphan cleanup and physical-device testing remain outstanding. Best-effort file deletion cannot guarantee crash cleanup.

## Arena attendance status increment
- Implements explicit, private, owner-and-game-scoped read of the existing server-authored attendance table; displays pending, verified, rejected, or no recorded check-in. Strict record parser and session identity checks, timeout, stale/focus/account-change rejection. Existing flag remains OFF. No attendance writes, location permission, location history, chat access change, or fabricated confirmation.
- The audited candidate has no trusted game-to-venue coordinate catalog or native location module. Before actual check-ins: verified venue provenance and server mapping, explicit foreground consent, independent server clock/radius/accuracy checks, anti-spoof/replay/duplicate controls, moderation and retention, actual-schema owner/cross-owner tests and physical-device QA. A coordinate-only client assertion cannot certify attendance.
