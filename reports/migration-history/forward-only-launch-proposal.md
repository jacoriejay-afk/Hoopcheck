# Forward-only database baseline — approval proposal (QA only)

Owner direction: prioritize launch-critical work. Preserve production's 221 deployed versions as the canonical historical record. Historical replay NOT PERFORMED; the reported validation exposed missing pre-ledger objects. No fabricated initial schema or mutation of deployed history.

Evidence: #1214 e362e568 actual-schema forward restoration, 106 reported PASS markers; #1215 3fcf196e, 107 verified uploaded log PASS markers, both exits 0, zero FAIL markers, direct session/MFA/identity/revoked-session probes, rollback markers and 30 matching SQL fingerprints. Uploaded log review is not an independently witnessed database rerun.

Before replacing historical replay as a release requirement, require named independent technical approval of: (1) schema-only current-state baseline and preserved ledger, immutable fingerprints, reviewed provenance and secret exclusion; (2) normalized complete catalog parity, not only counts, including roles/RLS/ACL/functions/triggers/extensions/storage; (3) isolated exact future forward delta, rollback/recovery and synthetic data/combined regressions; (4) authorized nonproduction backup/restore rehearsal and future unique-version ordering, checksums and drift guards; (5) documented limitations, unresolved history and data effects, retaining all historical bytes and tracking reconstruction as maintenance. Keep raw historical SQL outside Git/CI. Never execute the 218 legacy files against production or mark replay as passed.

Proposal only; no waiver, release approval, hosted mutation, ledger repair, provider activation, EAS build, store submission or paid resource. All existing release gates and independent review requirements remain.
