# Build 25 club crosswalk: offline review package
Base: `cdd6c5ec4a13f36e11ddf6a1134e2ed76768cd9a`. **4 reviewed club identities, 8 recorded candidate UUIDs, 0 approved pairs.** Nothing here imports, deactivates, redirects, merges, or changes records.

| Review lane | Initial disposition |
| --- | --- |
| A.B.B. EGO Spor | Two historical Ankara TBL/TBL2 IDs. Confirm current squad registration and exact season; keep both unchanged. |
| Abejas de León | Three men’s candidates in the pinned December sweep, including one not in the November report. Do not collapse it or the separate women’s squad. |
| Abra Weavers | One recorded MPBL exact-name candidate. Sweep for the sponsor alias; don't infer a second club by name or collapse separate MPBL/EASL season membership. |
| Achilleas Kaimakliou | Two historical men's IDs. Keep both until federation season registration and naming continuity are reviewed. |

## What an authorized reviewer runs on a restored snapshot only
1. Confirm the database is isolated, the source export is approved, and the snapshot date/version are recorded. Do not use a production connection string. Run:
   ```sh
   psql -X -v ON_ERROR_STOP=1 --dbname "$ISOLATED_RESTORE_DSN" \
     -f data/directory/reconciliation/build25-club-crosswalk-read-only.sql
   ```
   The SQL transaction is **read-only** and ends in rollback. Results include known UUID matches, missing UUIDs, country/side conflicts, same-country alias candidates (including the separate side), and FK/unique-index and potential reference metadata. A missing row never implies a new identity, and matching names never authorize changes.
2. Reconcile the exact squad, registered competition, season and source/provider identifiers. Inventory FKs, unique collisions and unkeyed/serialized references in the restore/app, including reviews, follows, rosters, historical memberships, schedules, venue/Team HQ claims, provider and billing metadata. The SQL inventories potential reference locations but does not claim to exhaust application JSON, provider records, remote records, or dynamic references. Keep authoritative records under their original UUIDs.
3. Review an exact UUID pair against a complete, current canonical lane export (included inactive records), excluding distinct squads/season records. Review every other recorded candidate explicitly with evidence or leave the club on hold. Record the approver, approval reference, evidence, signed squad/season/reference reviews, exact labels, and the existing planner’s snapshot fingerprint `pairFingerprint(keepRow, otherRow)`. Do not apply the November report's suggested keep IDs as approvals. For an approved offline alias projection only, put the reviewed fields in a copy of the crosswalk's `approved_pairs`: `clubKey, keepId, retireId, labels, approvedAliasOverlay:true, approvalRef, reviewerId, evidenceRef, survivorReason, referenceReviewRef, squadSeasonRef, snapshotFingerprint, identityConfirmed:true, distinctSquadExcluded:true, excludedCandidates:[{id,evidenceRef}]`. The planner's inherited `retireId` names the second ID, but this package does not retire it or alter direct links to it. Newly found candidate IDs must first be recorded with provenance in the reviewed registry; never use a display name in place of a UUID.
4. To generate a **review-only projected alias overlay** with rollback in an isolated workspace, save the three local inputs below and run:
   ```sh
   node --input-type=module <<'JS'
   import {readFileSync} from 'node:fs';
   import {buildReviewedAliasOverlay} from './scripts/build25-club-crosswalk.mjs';
   const load = path => JSON.parse(readFileSync(path,'utf8'));
   const plan = buildReviewedAliasOverlay(
     load('reviewed-crosswalk.json'), load('current-canonical-lane.json'),
     load('previous-offline-overlay.json'), {completeLane:true}
   );
   console.log(JSON.stringify(plan,null,2));
   JS
   ```
   Only set `completeLane:true` after verifying the inventory and provenance. For positive plans verify `before_sha256` and `after_sha256` against the canonical ordered arrays. `forward` is only an offline search-alias projection; `rollback` is the prior projection. The package wire-up never applies either to HoopCheck and never changes club names, direct UUID lookups, review owners, billing/payments, privileges, or history. Operational integration, record redirects and any write are separately out of scope.

## Evidence and deterministic checks
- The recorded agent manifests `db-name-match.json` and `index-part-{01,02}.json` are linked only for the exact pinned Abejas and Abra ordinals. Broader candidate groups and alias-screen results are not imported nor declared reviewed by this package. Primary evidence for each identity is in the crosswalk JSON and `reports/build25-directory-identity-notes.md`.
- `node scripts/test-build25-club-crosswalk.mjs` and `node scripts/test-directory-duplicate-pair-plan.mjs` pass against local deterministic fixtures.
- `PGLITE_MODULE=/tmp/<isolated-module>/dist/index.js node scripts/test-build25-club-crosswalk-sql.mjs` passes against disposable PostgreSQL-compatible fixture tables, including no effect on team IDs, review, history, payment references and metadata. No production-shaped restore or live environment was accessed.
- Current outcome: **all four held for explicit exact-UUID review; zero merge/import/write recommendations.**
