# Arena self attendance privacy and location release gates

Review only. No production authorization or migration execution.

## Candidate privacy lifecycle
- Self-reported records remain private and separate from verified evidence and published posts.
- A separately default-off authenticated API supports owner-only keyset export (100 rows per page), single-record removal, and removal of all self-reported history. Owner comes from the verified session, never the request body. Export is a live paginated view, not an immutable snapshot; users should avoid changing records during export.
- Web downloads each page as JSON; native uses the explicit operating-system share sheet. The web and native UI expose individual removal with a separate confirmation of a visible export record, and all-history removal. Individual records currently display the canonical game ID and recorded time; descriptive labels and device UX remain to be accepted.
- Active verified sessions can access privacy controls independently of membership. Frozen, unverified or otherwise restricted accounts continue through the existing Privacy Request Center.
- Proposed retention: keep private history until owner removal or account deletion, subject to an approved privacy policy and any required legal obligations. Account cascade must be verified against actual erasure order. The abuse counter stores only owner and up to 12 timestamps, not game IDs. Deletion of attendance does not reset it. Cleanup RPC removes fully expired quota rows; operator scheduling, monitoring and explicit retention approval remain required. No automatic schedule is activated.
- Verified records and publicly published posts are not deleted by this self-attendance endpoint; separate applicable privacy and content controls remain authoritative.

## Account-wide privacy integration — HOLD
- The candidate now serializes submissions and owner privacy operations with the existing account-deletion advisory lock (owner UUID, seed 17001), rechecking deletion request status after acquisition. No new grant on the private frozen-account table. Direct freeze and concurrent session-revocation acceptance against the real schema remains necessary.
- Account export worker candidate: `supabase/candidates/account_export_fulfillment_review_only.sql`, function `hoopcheck_export_private.work_one()`. Add a versioned owner-filtered export section for self attendance; include only approved fields. Review the separate personal journal and verified evidence scopes independently. Update scope version, manifest, record-count limits, and rollback together; do not silently replace the worker or change existing queued/ready job contracts.
- Account erasure: prove owner rows in both self attendance and quota tables are removed during the existing approved worker lifecycle; FK cascade alone is insufficient evidence of actual worker completion. Include any export snapshots in existing cleanup, verify no post-freeze recreation, test retries and preserve unrelated owners/verified records. No new worker grants or production changes authorized by this document.
- Existing mobile CI at `9ca47d0` stopped before typecheck at the npm audit step: three moderate dependency findings in react-native-svg / css-select / css-what. Vendored provenance passed. Maintain the zero-vulnerability gate and coordinate an SDK-compatible dependency remediation; no forced downgrade or exemption.
- Personal unlisted-game journal is a separate stacked candidate (#1339). Integrate only after both candidates are independently accepted; avoid duplicate privacy controls and overlapping edits.

## Optional proximity confirmation — HOLD
The current approved venue mapping contains venue identity, name, source reference and enabled flag, not trusted coordinates. Native package manifest does not include expo-location. Do not infer coordinates from club identity, use a phone location as venue evidence, or label a GPS fix as verified attendance.
Implementation acceptance requires:
1. Independently approved venue coordinate source and coordinate accuracy policy, including multi-venue clubs.
2. Web foreground permission and SDK-compatible pinned native location dependency/lockfile; denial, timeout, unavailable permissions and approximate location leave ordinary self-check-in usable.
3. Explicit opt-in for a one-time local comparison; no raw coordinates, background collection, analytics payloads or persistent location data. Any resulting proximity indication remains unverified and separate from badge/reward logic.
4. Device tests on iOS and Android, browser permission tests, mock/spoof behavior and account-switch cancellation. No activation without these checks.

## Acceptance boundary
Disposable PostgreSQL fixture checks basic behavior, quota, grants, foreign-owner isolation, account cascade and disposable teardown. It does not prove current production schema compatibility, exact forward/rollback ACL equality, actual account-deletion worker integration, export completeness for other attendance modes, or physical-device acceptance. Rehearse on an authorized isolated production-schema copy and obtain separate production approval. Never run destructive fixture teardown against a live database. Verified QR remains separately gated on genuine venue/verifier authorization and replay/window/evidence acceptance.
