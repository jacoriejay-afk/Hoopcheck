# D5 financial-survivor boundary and V9 installed-wrapper reconciliation (2026-12-24)

**Review-only source, current main `f696fcfe0adab09932c0f5341c0bae23ef537f17`.** No hosted installation, activation, grants, requests, worker schedule or data mutation. Both new SQL candidates end in `ROLLBACK`. Local tests use synthetic-only PGlite; they are not signed Supabase acceptance.

## D5: preserve financial records before erasing identity

The independently observed current Production FK catalog contains these direct billing-class relationships:

| Source relation | Auth/Profile action |
| --- | --- |
| `hoopcheck_billing.payment_history` | Auth CASCADE |
| `hoopcheck_billing.purchase_intents` | Auth CASCADE |
| `public.apple_memberships` | Auth CASCADE |
| `public.stripe_trial_claims` | Auth CASCADE |
| `public.subscriptions` | Profile CASCADE |
| `hoopcheck_billing.apple_owners` | Auth SET NULL |
| `hoopcheck_billing.apple_transactions` | Auth SET NULL |
| `hoopcheck_billing.trial_claims` | Auth SET NULL |
| `public.ambassador_attributions` | Auth SET NULL |
| `public.ambassador_grants` | Auth SET NULL |

Merely omitting direct DELETE calls to these tables does not preserve the records. Conversely, SET NULL still needs provider reconciliation and an approved disposition for identifiers and retained fields. The scope must include indirect links and provider event references as well; this inventory is deliberately not full erasure proof.

The candidate `appstore_deletion_billing_cascade_diagnostic_review_only.sql` compares both directions of the exact ten-edge catalog; missing, altered or new edges deny catalog parity. It validates the service-only Step 5 lease, frozen owner and policy, reports only class names whose direct CASCADE rows exist, and rechecks the lease. Empty classes, catalog drift, or populated classes **all** remain incomplete. It makes no row changes and does not authorize deletion. Production scope Step 5 continues to throw; this diagnostic is not wired into production. The existing count-only billing-inventory candidate likewise cannot certify lawful retention.

### Required next implementation (not authorized by this candidate)

1. **Legal classification by record class and jurisdiction.** The December 16 owner proposal explicitly remains subject to independent legal and provider review; it is not a statutory-retention receipt. For each record class and field, record the retention purpose and legal basis, trigger/end period, minimization, legal hold/release handling and disposal rule; document authoritative approval revision and approved schema version. Do not presume one blanket duration or classify every billing table as financial evidence. Preserve no more than required. [Apple account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/), [IRS record periods](https://www.irs.gov/businesses/small-businesses-self-employed/how-long-should-i-keep-records), and GDPR [Articles 5 and 17](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/) inform review, not legal signoff. No automatic subscription cancellation.
2. **Authoritative disposition and reconciliation per class.** Review Stripe subscription/payment/trial and provider event identifiers, Apple membership/transaction/intent/owner/payment history and trial evidence, Play membership/claim/intent/replacement/fulfillment/supersession/region data, ambassador grant/attribution/commission/payout/audit and indirect references. Treat active subscriptions, disputes, provider-event gaps and unidentified future callbacks as separate holds. Capture supported provider reconciliation receipts with exact class, owner-bound lease, evidence revision, provider state, and approved policy; do not log raw provider/customer identifiers.
3. **Survivor proof, not generic copy.** For each approved retained class, author an explicit minimal projection and a private, RLS-protected retention representation with no Auth/Profile CASCADE dependency. Alternatively approve a specific FK disposition preserving exactly required records. For each class authorized for erasure, require its reviewed erase path. Reconcile exact source identities/versions, counts and canonical digest to independently read retained projection/receipt, verify every originally in-scope record is accounted for, and deny lost, duplicate, out-of-scope, or foreign records. Retain opaque request/receipt identifiers only as legally approved, not full source rows or identity/contact copies. The service worker cannot approve legal policy or mint a positive survivor receipt from an inventory or self-reported provider state.
4. **Atomicity and race safety.** Do not advance from a successful diagnostic. The durable Step 5 proof must bind request, owner, fence, policy version, exact scope and independent provider state. Recheck prior to profile erasure and Auth identity deletion with reviewed locking/fencing and provider-event handling that prevents new cascade-loss or new orphaned provider records during deletion. A read-before-delete check alone is not sufficient. No bypass around the existing finalization-fence checks or optional (held) Auth-catalog revocation.
5. **Signed disposable account rehearsal.** Install only approved/reconciled exact dependencies into a disposable production-equivalent schema and use the official signed client and protected worker. Validate retained approved synthetic financial records remain intact while erasable identity and data are removed, an unrelated account survives, provider holds prevent completion, and late callback/lease/version/replay cases fail safely. All twelve worker checkpoints, independent Auth/session absence and scrubbed delivery/completion receipt remain required. Do not activate D5 based on the diagnostic, PGlite or a zero-count account.

## V9: source-only current-schema reconciliation

The Dec 14 historical schema export was not recovered. This is a **fresh targeted current-catalog metadata reconciliation**, not that historical file, not a full `pg_dump`, and not an importable schema. No account rows, credentials, or private record contents were inspected or exported. A fresh schema-only restore artifact and prior reviewed dependency guards are still needed for a signed disposable GoTrue/PostgREST rehearsal.

Three current Production body pins match their original reviewed baselines: `verified_owner()` = `3eebcb373696fc7e202bad329c647d68`; `owner_action(text,uuid,bigint)` = `81485c8022914260ed76c429b8cd5af1`; `public.run_account_export_worker()` = `331d590b8d2f1a09b730acc77af018e5`. The other five body pins differ because the exact reviewed transformations were previously installed. Each replacement occurs once; reverse-checking that literal transformation in memory yields the exact prior expected MD5. Do not rerun the installed bridge or legacy-media files.

| Function | Current body MD5 | Original reviewed body MD5 |
| --- | --- | --- |
| `work_one()` | `253468c3fe889dc23b06f3e03936e3c6` | `c7c010e3e9d60b7d047be8c808906221` |
| `owner_media_manifest(uuid,uuid)` | `7e6648ddf03cf0ed37ec27d8a1b3f11d` | `fc6aba28e13b83950d345e3739b73e1a` |
| `resolve_media(uuid,uuid,uuid)` | `ef55d6eb28116562cc35fea2238b613e` | `919dc9ff4bab5df3d41de97b1d0b61e8` |
| `prepare_media_inventory(uuid)` | `53304833692b91dfa3542b98724fd36c` | `fd069e29ccca5639ac81352995e904bc` |
| `prepare_next_media_inventory()` | `f7789bddc1c8ce0b52739b22ffab90d7` | `9603cf3a098be080f3a89aada9ab9934` |

The installed V9 public wrapper is still the exact pre-#1734 body (`efc7ce501b118a0595b48eb3abc2048f`), with postgres-only EXECUTE. `hoopfeed_comment_attachment_v9_installed_wrapper_reconciliation_review_only.sql` requires that exact body, owner, config, ACL, active V5 and disabled V9 worker before replacing it with the existing reviewed #1734 body (`3ddc1c410dc6f2bdbdc915b1d8f54beb`). It verifies the exact same ACL and leaves flags, grants, jobs and scheduler unchanged; always rolls back by default. The fixture proves V5 owner status/cancel/download/request compatibility while V9 remains paused, foreign/malformed denial, no client grants, default rollback and refusal of an already-applied body. Do not apply this reconciliation file during a fresh install with an already-corrected wrapper.

Production has inline storage/export foundations, but the V9 release policy/ready/prune and public inline manifest/download RPCs are absent. Scheduler body remains the unmodified V5 entry point. Test has none of the eight pinned export functions or the export foundation; it cannot be treated as a signed production-equivalent V9 rehearsal. Next: obtain the exact historical file from the original Work chat or obtain an authorized, fresh schema-only PostgreSQL dump with actual source timestamp and SHA-256. Reconcile every dependency and existing installed source against its schema in isolated restore, then run the genuine signed no-charge owner/nonowner media job acceptance. Preserve V5's natural seven-day expiry, existing ready jobs, existing scope and scheduler; do not enable V9 based on metadata or the local fixture.

## Focused local test execution

```sh
node --test scripts/test-account-deletion-billing-cascade-diagnostic.mjs scripts/test-account-export-v9-installed-wrapper-reconciliation.mjs
```

Both use the existing disposable PGlite module (set `HOOPCHECK_DISPOSABLE_PGLITE_MODULE` to the reviewed local module when needed). No migration, provider operation, signed hosted test, deployment, build or OTA is performed by these fixtures.


### Transactional financial dependency fence rehearsal

The follow-up candidate `account_deletion_financial_dependency_fence_review_only.sql` is a reversible, rollback-only migration strategy, not a retention release. It locks the two parent relations and all ten exact currently observed financial referencing relations before catalog verification, requires the current definitions to be validated and non-deferrable, atomically replaces the ten automatic CASCADE/SET NULL actions with RESTRICT, and independently compares the resulting catalog. A new or changed financial FK aborts the transaction. This purposely blocks parent deletion before an approved explicit disposition, including automatic link loss on SET NULL. It does not change provider records or policy. Installing this fence on a live database requires review of all other deletion callers and a bounded lock window; it is not authorized by this document.

The empty, RLS-forced, no-runtime-grants class registry is only an architecture contract. Each of the ten named classes needs an exact policy version, a reviewed erase/retain-projection disposition, separate legal and provider document digests, and, for retention, a separately reviewed projection schema digest and retention-rule digest. No blanket retention, no guessed fields, no default policy rows, no receipt minting path. Digest format validation is not signature verification, and does not approve a policy. A future approved implementation must bind policy documents and signatures independently, use explicit per-class projection fields rather than whole-row JSON, prove exact before/after disposition inside the locked transaction, enforce provider fences for concurrent events and retain only approved records with a reviewed expiry executor. Until then the D5 Step 5 throw remains.

The disconnected synthetic PGlite test proves every individual FK prevents parent deletion, preserving unrelated survivor records; catalog drift aborts, replay rollback leaves the schema untouched, ordinary app/service roles cannot read or write the empty policy registry, and invalid class/retention-without-projection is rejected. This is dependency behavior proof, not the real twelve-step signed D5 run or authority to retain personal records.

### Current schema snapshot acquisition

The canonical repository has 285 ordered migration files, but the earliest migration already alters pre-existing `public.reviews`, `public.review_reports`, and `public.admin_roles`; that sequence is not a complete baseline. Build 9's existing PG17 workflow explicitly uses synthetic fixtures and disclaims actual schema parity. This environment has neither pg_dump/psql nor Supabase CLI/Docker, and no configured DB connection in the process environment. The authorized hosted connector supports read-only catalog queries, but not a schema-only pg_dump or signed local database stack. The exact December 14 artifact remains inaccessible here. Do not replay partial migrations and describe them as a fresh exact restore. A legitimate current schema-only dump with its own timestamp, SHA256, source project provenance, and reviewed catalog identity is the next external prerequisite; no data export and no new credentials in chat. Preserve V5's existing natural expiry uninterrupted.
