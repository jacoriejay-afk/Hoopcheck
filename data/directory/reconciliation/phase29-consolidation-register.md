# Phase 29 — isolated directory consolidation

- Main baseline: `14f7637ac9b1e9b01cd104afb602f66a0d37056e`.
- Search parent: `0a2b4261a6fac074b61492be08fd7ef142eb862c`; isolated regression run 49098164966: 7/7 passed.
- Data source: `ed41ec4918ad6b0938824619c58c9ef0f29c7126`. Existing 23 source batches and reconciliation files transferred by unchanged Git blob IDs, including prior African records without expansion.
- Existing global-index and consolidated-import-queue record 2,101 entries; owner reports 2,104. Current raw total and three-row discrepancy require verification; do not invent rows or alter original index.
- 45 league proposals and 584 team proposals in pinned rollback-only SQL; not authorized inserts. 417 men's rows and 167 authoritative women's rows with same-ID mirrors expected by combined fixture.
- Canonical identities, sponsor aliases, current league affiliations, unresolved collisions and live-schema/RLS acceptance remain open. Disposable fixture is not production-schema acceptance.
- No production imports, migrations, merges, deployments, OTA or release builds authorized. Build 24 locked.

## Phase 30 — read-only production screening

- Verified the original 23 raw datasets contain 2,101 source entries in total; the owner-reported 2,104 is not supported by this frozen source. Preserve all rows unchanged.
- Combined disposable PostgreSQL workflow 49098313177 passed on consolidated commit `3c14b636e934e0d139e99d733ff5dbae72eee918`.
- Read-only production catalog confirms required directory tables/columns, both named insert triggers, gender-specific league foreign keys and RLS enabled on the four directory tables. Existing PR17 test environment lacks the women's league table, required trigger and FK definitions, and several required league columns. No separate production preview branch exists. Do not use it as a production replica.
- All 487 ID-bearing hints out of 619 total matched active authoritative rows with identical country, gender and name. 132 null-ID hints remain discovery-only, not confirmed identities.
- Greek read-only screen: 151 opening-roster entries against 56 existing authoritative Greek rows (men's teams and women's teams, including inactive). Exact normalized spelling, transliteration, supplied alternative names and existing ID hints found 10 entries with existing matches, all already held. None of 132 proposed entries matched by those limited rules. No-match is not proof of unique identity; preserve existing holds and require independent current affiliation and alias evidence before activation.
- Production-schema restore, production-equivalent rollback rehearsal and website/native runtime acceptance still outstanding. No production or test database writes, provisioning, migration, deployment, OTA, or release build performed.

## Phase 31 — production-derived schema slice

- Commit `e821a0e286f50c1bd26e5b37062450abf700888f` reconstructs ten production table definitions, 41 indexes (including constraint-backed indexes), three directory functions and four triggers from read-only catalog queries in an isolated PostgreSQL 17 service. Auth/users and profiles are synthetic key-only dependencies. Full RLS policies, grants, ownership, live directory contents and full dependency graph are not restored.
- Rollback snapshots expanded from six to ten tables. Existing pinned SQL and all staged source records unchanged.
- Workflow 49100427346: not yet complete at observation. Do not claim full production acceptance from this scoped fixture.
- No production or persistent test database writes, migrations, imports, merges, deployments or release builds. Build 24 locked.

## Phase 32 — policy composition

- Production-derived fixture workflow 49100427346 passed; all ten snapshots restored, 584 team identities including 167 same-ID women mirrors.
- Added disposable test of 19 captured directory policies and anon/authenticated table grants. Synthetic session, MFA and admin functions test composition only, not underlying production authorization implementations. Market-executor grants are not modeled or accepted. No database or production changes.

## Phase 33 — directory permissions and native query integration

- Workflow 49100761208 passed all 19 production-derived policy-composition checks with synthetic authorization inputs, plus the 584-team rehearsal and ten-table rollback.
- Fixed missing native women's league level search. Added executable native global/team query-chain regressions for country, gender, active status, aliases and paging. Physical-device/browser runtime and full authorization dependency acceptance remain outstanding.

## Phase 34 — read-only candidate collision preflight

- Search workflow 49101638148 passed 10/10, including three native query-chain tests. Device/browser runtime not established.
- Screened all ten pinned team packages (211 + 373 = 584 proposed rows) against production authoritative men's and women's tables, including inactive records, using normalized exact names, available parsed package aliases and selected regex patterns, country/gender scoping and Taiwan/Chinese Taipei equivalence for the Pacific package. No matches returned. This is a limited read-only collision screen, not complete execution of every package guard or canonical/source clearance; no-match does not establish a unique club.
- All 45 league plans screened by case-insensitive exact name/country/gender against production: no matches returned. Alternate league names, season validity and actual affiliation require independent evidence.
- No source datasets, SQL package pins, existing records or production settings changed. No import authorization. Build 24 locked.

## Phase 35 — staged total reconciled

- Original 2,101 entries plus three separately preserved NBL1 supplemental records = 2,104. Verified absence by name and gender in the original NBL1 source, and presence in the subsequent 123-entry NBL1 reconciliation. Centre of Excellence (men) remains held; Rockhampton Rockets (men) and Gold Coast Rollers (women) already belong to the 117-row historical-season rehearsal. Do not double-count them.
- Added staged-season-reconciliation.json with source blob pins and per-package season labels. 378 of 584 rehearsal candidates carry 2026-27 labels, 206 carry calendar-year 2026 labels. Neither label proves current membership or authorizes active listings.
- No source rows, SQL packages or production changes. Remaining canonical/affiliation and final runtime gates remain open.

## Phase 36 — German women's affiliation overlay

- Corroborated 11 previously held DBBL Nord 2026–27 entries with official division/season sources and current results. Corrected playing names and retained aliases; no obvious conflict in four existing authoritative German women's rows. The 11 are already included in 2,104 staged total, not additional source entries.
- Added separate rollback-only package, pending integration and rehearsal; previously accepted 584 package remains unchanged. Reuses existing planned German 2. DBBL league. No activation or legal identity clearance.

## Phase 37 — combined German package integration

- Pinned the DBBL Nord package blob `31fd1fcd8d4b5dcb3d3a6f8181d75c955199ed8c` without modifying any prior package. New combined rehearsal expectations: 595 identities (417 men, 178 women), 178 authoritative women's rows and same-ID mirrors, unchanged 45 league plans and 2,104 staged source records. Season buckets: 389 with 2026–27 labels, 206 with 2026 labels.
- Added explicit German league foreign-key/readback and fan-group/moderator assertions for newly inserted clubs. Updated branch-only workflow path filters to catch all rehearsal SQL package edits. CI result pending; no production or persistent test database write, merge, migration, deployment, OTA or release build.

## Phase 38 — confirmed DBBL rehearsal defect

- Workflow 49103941886 failed at the DBBL preflight because SQL alias c shadowed the PL/pgSQL record c before assignment. Renamed only the SQL alias to candidate_row and re-pinned that package (25747228ad3e8f822bbd1b8ebf90a7354d7480b7); all other package blobs preserved. No change to candidate names, affiliations, guards or counts. Corrected workflow pending verification.

## Final directory handoff — Phase 39 (2026-12-13)

**Frozen technical candidate:** `7d9dea2d23de358ba38344292bc174ee3568df25`. Production main baseline `14f7637ac9b1e9b01cd104afb602f66a0d37056e`; 29 commits ahead, zero behind, 72 changed files, zero migration changes. This handoff is documentation-only and does not authorize production activation.

- Final combined workflow 49104593217, job 151050185635: SUCCESS. 595 team identities (417 men, 178 women), 45 proposed league records, 11 DBBL Nord candidates, women's same-ID mirror and league affiliation checks, new club fan-group/platform moderator assertions, all ten rollback snapshots restored. Synthetic directory policy composition also passed.
- Search workflow 49101638148: 10/10 passed, including native query-chain regressions; no subsequent search implementation changes in frozen candidate. Prior 487 ID-bearing hints verified read-only. The 132 null-ID hints remain discovery-only.
- Staged total 2,104 (2,101 immutable indexed entries + three NBL1 supplemental records). 595 rehearsal candidates are a subset, not a second count or authorization to publish; other 1,509 staged entries are outside the rehearsal scope (including existing, historical, duplicate-risk and held records). 389 candidates carry 2026–27 labels, 206 carry calendar-year 2026 labels; these are evidence periods, not proof of present membership.
- Technical rehearsal and scoped search regression workstream closed; production activation **HOLD**. Do not run further redundant fixture cycles. Before any import, confirm canonical identity and current affiliation for the intended rows, revalidate conflicts against current production, obtain production-equivalent authorization/dependency acceptance and complete final website/iOS/Android runtime acceptance on the integrated release candidate. The isolated schema slice and synthetic authorization inputs do not substitute for those gates. Rehearsal SQL is rollback-only, not an activation artifact. No additional regional expansion or African expansion in this handoff.
- No production imports, merges, deployments, migrations, OTA publications, or release builds performed. Build 24 remains LOCKED.
