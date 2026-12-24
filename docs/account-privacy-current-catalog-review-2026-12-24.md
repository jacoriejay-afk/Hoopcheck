# D5 financial-survivor boundary and indirect provider classification (2026-12-24)

**Review-only source, reconciled to main `e021b2a3c33bc9a8de640ce98ce20ba5d656d4d8`.** No hosted installation, activation, grants, requests, worker schedule or data mutation. All three new SQL review candidates end in `ROLLBACK`; local tests are synthetic PGlite, not signed Supabase acceptance.

The dormant V9 wrapper correction is separately completed in #1800 (merge `a1070819f7b179bb63a2697b855bf00ce5d29ede`; verified Production migration `20261224114811 hoopcheck_export_v9_dormant_wrapper_1800`). This branch no longer contains its superseded candidate or test. Do not reapply it or change V5/V9 switches.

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


### Transactional financial dependency fence rehearsal

The follow-up candidate `account_deletion_financial_dependency_fence_review_only.sql` is a reversible, rollback-only migration strategy, not a retention release. It locks the two parent relations and all ten exact currently observed financial referencing relations before catalog verification, requires the current definitions to be validated and non-deferrable, atomically replaces the ten automatic CASCADE/SET NULL actions with RESTRICT, and independently compares the resulting catalog. A new or changed financial FK aborts the transaction. This purposely blocks parent deletion before an approved explicit disposition, including automatic link loss on SET NULL. It does not change provider records or policy. Installing this fence on a live database requires review of all other deletion callers and a bounded lock window; it is not authorized by this document.

The empty, RLS-forced, no-runtime-grants class registry is only an architecture contract. Each of the ten named classes needs an exact policy version, a reviewed erase/retain-projection disposition, separate legal and provider document digests, and, for retention, a separately reviewed projection schema digest and retention-rule digest. No blanket retention, no guessed fields, no default policy rows, no receipt minting path. Digest format validation is not signature verification, and does not approve a policy. A future approved implementation must bind policy documents and signatures independently, use explicit per-class projection fields rather than whole-row JSON, prove exact before/after disposition inside the locked transaction, enforce provider fences for concurrent events and retain only approved records with a reviewed expiry executor. Until then the D5 Step 5 throw remains.

The disconnected synthetic PGlite test proves every individual FK prevents parent deletion, preserving unrelated survivor records; catalog drift aborts, replay rollback leaves the schema untouched, ordinary app/service roles cannot read or write the empty policy registry, and invalid class/retention-without-projection is rejected. This is dependency behavior proof, not the real twelve-step signed D5 run or authority to retain personal records.


## Indirect dependencies not accounted for by original Step 5 counts

Read-only production catalog metadata 24 Dec confirmed the following additional scope. No customer rows, payloads, credentials, provider calls, or per-account observations were inspected. The exact complete-account-deletion worker already has the finalization fence and minimized receipt writer: body MD5 `4725af30d08d827727eaa92aecaddd82`. It requires absent Auth user/session/refresh records, scrubbed delivery, and writes the minimized receipt in the same transaction as completed state. The worker is disabled with the existing policy bound and zero requests. Do not reinstall older finalizer definitions. Retiring the linked request/worker/freeze records after completion is a separate unresolved obligation; do not assume the minimized receipt removes them.

| Relationship/class | Correct boundary | Proposed review question (not an approved disposition) |
| --- | --- | --- |
| Ambassador ownership and actor references | Count owned grants separately from grants approved by subject. Traverse only owned grants or subject-referred attribution to commissions; actor-only references do not confer ownership. | Retain minimum legally required agreement/commission/invoice/refund/payout evidence, if applicable, under counsel-approved period. Distinguish actor audit references and acquisition tokens/clicks from actual financial evidence. |
| Commission adjustments, refunds, payment fingerprints | Exact commission/attribution linkage; do not read payload or fingerprint values. | Retain minimal accounting amounts, currency, transaction timing and restricted reconciliation identifiers only as required; review anti-fraud fingerprints separately. |
| Payout items | Count subject-linked commission lines and owned payouts; a shared payout's other lines are not subject-owned. | Preserve other sellers' accounting records and needed linkage; assess whether projection is needed rather than deleting a shared payout. |
| Apple ownership, transactions, memberships | User-id references plus exact (environment, original transaction ID) lineage, not a match across Sandbox/Production. | Preserve legally required genuine transaction/payment/refund evidence and establish verified purchase ownership/provider conflict handling; operational entitlement state and pending intents require separate disposition. |
| Apple trial claims | Direct owner; claim's original transaction ID alone is an ambiguous possible match (no environment field). | Review fraud/replay purpose and duration, no inferred owner relationship or unlink. |
| Play claims, intents, replacements, supersessions, fulfillment | Direct owner plus composite environment/package/fingerprint and exact intent reference. Not a full transitive graph. Membership/notification fingerprint-only matches are separately uncertain. | Retain only required transaction/refund/reconciliation evidence; evaluate security retention for replay records separately. Never copy credential envelope into retained projection. |
| Stripe subscriptions/trials | Direct owner rows only. `subscription_events.payload` and `stripe_webhook_event_claims` have no authoritative owner FK in the inspected catalog. | Determine required financial evidence vs operational entitlement/trial data. Reconcile actual provider events and active obligations without assuming local zero counts prove absence. |
| Apple notification deduplication and ambassador audit | Apple notifications only store UUID/hash/timestamp; audit details can hold unkeyed context. No payload scan. | Independent event/retention review; retain no raw payload or actor identifiers unless justified. |

The new `account_deletion_billing_indirect_review_inventory.sql` is a private, service-only, exact frozen Step 5 lease-bound count diagnostic. It returns no identifiers, no contents, and explicitly reports incomplete transitive/unkeyed scope and mandatory provider reconciliation. Missing schema dependencies fail closed. Its synthetic regression demonstrates actor vs owner separation, a shared payout with foreign commission items, Apple same-original-ID across environments, Play same fingerprint across environments/packages, masked provider identifiers, empty inventory still held, and wrong actor/lease/policy/step rejection. It never reads provider payloads or credential envelopes. It is not wired to the worker and cannot create legal or provider proof. Neither a zero result nor count parity authorizes financial deletion, automatic cancellation, identity unlinking or advancement of Step 5.

## Focused fixtures

```sh
node --test scripts/test-account-deletion-billing-cascade-diagnostic.mjs scripts/test-account-deletion-financial-dependency-fence.mjs scripts/test-account-deletion-billing-indirect-review-inventory.mjs
```

Each uses a disconnected PGlite module (set `HOOPCHECK_DISPOSABLE_PGLITE_MODULE` to the reviewed local module when needed). The first two were already accepted on the prior head; the indirect fixture is new. No production migration, hosted signed run, provider operation, deployment, build or OTA is performed by these fixtures.

### Current schema snapshot acquisition

The previously inspected repository had 285 ordered migration files, but the earliest migration already alters pre-existing `public.reviews`, `public.review_reports`, and `public.admin_roles`; that sequence is not a complete baseline. Build 9's existing PG17 workflow explicitly uses synthetic fixtures and disclaims actual schema parity. This environment has neither pg_dump/psql nor Supabase CLI/Docker, and no configured DB connection in the process environment. The authorized hosted connector supports read-only catalog queries, but not a schema-only pg_dump or signed local database stack. The exact December 14 artifact remains inaccessible here. Do not replay partial migrations and describe them as a fresh exact restore. A legitimate current schema-only dump with its own timestamp, SHA256, source project provenance, and reviewed catalog identity is the next external prerequisite; no data export and no new credentials in chat. Preserve V5's existing natural expiry uninterrupted.

