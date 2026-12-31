import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Disposable rehearsal for the F5 billing retention candidate. Fixture
// surface only: stub deletion state plus the twenty inventory source tables
// with exactly the columns the inventory and the writer read, then load the
// real inventory candidate and the real F5 candidate and drive both RPC
// pairs through their public wrappers. PGlite resolves via F5_PGLITE (the CI
// fixture workflow installs it into the runner temp dir, dm2 pattern) or the
// package name when dev dependencies are present.
const { PGlite } = await import(process.env.F5_PGLITE || '@electric-sql/pglite');
const load = name => readFile(new URL(name, import.meta.url), 'utf8');

test('F5 retention proof: empty, unreconciled, reconciled, drift, legal hold, scope refusals', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema hoopcheck_billing; create schema hoopcheck_deletion_private;
      select set_config('f5.jwt_role', 'service_role', false);
      create function auth.jwt() returns jsonb language sql stable as $$
        select jsonb_build_object('role', coalesce(current_setting('f5.jwt_role', true), '')) $$;
      create table public.account_deletion_requests(id uuid primary key, user_id uuid not null);
      create table hoopcheck_deletion_private.worker_state(request_id uuid primary key, fence uuid not null, next_step integer not null, policy_version text not null);
      create table hoopcheck_deletion_private.frozen_accounts(request_id uuid not null, owner_id uuid not null);
      create table public.test_worker_guard(request_id uuid primary key, ok boolean not null);
      create function public.assert_account_deletion_worker(p_request uuid, p_owner uuid, p_fence uuid)
      returns boolean language sql stable as $$
        select coalesce((select ok from public.test_worker_guard where request_id = p_request), false) $$;
      create table public.subscriptions(id uuid, user_id uuid, stripe_subscription_id text, created_at timestamptz);
      create table public.stripe_trial_claims(user_id uuid, checkout_session_id text, reserved_at timestamptz, state text);
      create table public.apple_memberships(id uuid, user_id uuid, original_transaction_id text, signed_at timestamptz);
      create table hoopcheck_billing.apple_owners(environment text, user_id uuid, original_transaction_id text, created_at timestamptz);
      create table hoopcheck_billing.apple_transactions(user_id uuid, transaction_id text, original_transaction_id text, price_milli bigint, currency text, purchased_at timestamptz);
      create table hoopcheck_billing.purchase_intents(id uuid, user_id uuid, created_at timestamptz);
      create table hoopcheck_billing.trial_claims(id uuid, user_id uuid, trial_transaction_id text, app_transaction_id text, created_at timestamptz);
      create table hoopcheck_billing.payment_history(user_id uuid, first_paid_at timestamptz);
      create table public.play_memberships(id uuid, user_id uuid, fingerprint text, verified_at timestamptz);
      create table public.play_purchase_claims(environment text, owner_id uuid, fingerprint text, account_id text, product_id text, created_at timestamptz);
      create table public.play_purchase_intents(intent_id uuid, owner_id uuid, price_micros text, currency text, issued_at timestamptz);
      create table public.play_purchase_replacements(id uuid, owner_id uuid, created_at timestamptz);
      create table public.play_fulfillments(environment text, owner_id uuid, fingerprint text, generation integer, product_id text, committed_at timestamptz);
      create table public.play_token_supersessions(owner_id uuid, previous_fingerprint text, successor_fingerprint text, created_at timestamptz);
      create table public.play_account_regions(owner_id uuid, region_code text, updated_at timestamptz);
      create table public.ambassador_grants(id uuid, user_id uuid, approved_by uuid, created_at timestamptz);
      create table public.ambassador_attributions(id uuid, referred_user_id uuid, ambassador_id uuid, created_at timestamptz);
      create table public.ambassador_commissions(id uuid, ambassador_id uuid, attribution_id uuid, stripe_invoice_id text, commission_minor bigint, currency text, paid_invoice_at timestamptz);
      create table public.ambassador_payouts(id uuid, ambassador_id uuid, approved_by uuid, settled_by uuid, external_reference text, amount_minor bigint, currency text, created_at timestamptz);
      create table public.ambassador_owner_audit(id uuid, actor_id uuid, ambassador_id uuid, created_at timestamptz);
    `);
    await db.exec(await load('../appstore_deletion_billing_inventory_review_only.sql'));
    // Only this disconnected PGlite fixture may commit the legacy candidate.
    // The checked-in SQL always rolls back on a normal database connection.
    const candidate = await load('../appstore_deletion_billing_retention_proof_review_only.sql');
    assert.match(candidate, /^BEGIN;/);
    assert.match(candidate, /\nROLLBACK;\n$/);
    assert.doesNotMatch(candidate, /^COMMIT;/m);
    await db.exec(candidate.replace(/\nROLLBACK;\n$/, '\nCOMMIT;\n'));

    const P = 'hoopcheck-deletion-v1-owner-approved';
    const records = 'hoopcheck_deletion_private.billing_retention_records';
    const proofs = 'hoopcheck_deletion_private.billing_retention_proofs';
    const gate = 'hoopcheck_deletion_private.billing_retention_gate';
    const preserve = (r, o, f, evidence) => db.query('select public.deletion_billing_retention_preserve($1,$2,$3,$4,$5) as r', [r, o, f, P, evidence]).then(x => x.rows[0].r);
    const proof = (r, o, f, p = P) => db.query('select public.deletion_billing_retention_proof($1,$2,$3,$4) as r', [r, o, f, p]).then(x => x.rows[0].r);
    const one = async (sql, args) => (await db.query(sql, args)).rows[0];
    const count = async (sql, args) => (await one(sql, args)).n;
    const seed = async (r, o, f) => {
      await db.query('insert into public.account_deletion_requests values ($1,$2)', [r, o]);
      await db.query('insert into hoopcheck_deletion_private.worker_state values ($1,$2,5,$3)', [r, f, P]);
      await db.query('insert into hoopcheck_deletion_private.frozen_accounts values ($1,$2)', [r, o]);
      await db.query('insert into public.test_worker_guard values ($1,true)', [r]);
    };

    // Purge gate ships disabled.
    assert.equal(await count(`select purge_enabled::text as n from ${gate}`), 'false');

    // Case 1: empty account — every stream explicitly empty_attested.
    const R1 = '10000000-0000-4000-8000-000000000001', O1 = '20000000-0000-4000-8000-000000000001', F1 = '30000000-0000-4000-8000-000000000001';
    await seed(R1, O1, F1);
    const w1 = await preserve(R1, O1, F1, null);
    assert.equal(w1.recorded, true);
    for (const s of ['stripe', 'apple', 'play', 'ambassador']) assert.equal(w1.streams[s].status, 'empty_attested', s);
    const p1 = await proof(R1, O1, F1);
    assert.equal(p1.verified, true);
    assert.equal(p1.retention_policy_version, 'hoopcheck-billing-retention-v1-owner-approved-20261225');
    assert.equal(p1.retention_rule, 'F5-20261225');
    assert.equal(p1.streams.stripe.status, 'empty_attested');
    assert.equal(await count(`select count(*)::int as n from ${proofs} where request_id=$1`, [R1]), 1);
    assert.equal(await count(`select count(*)::int as n from ${records}`), 0);

    // Case 2: billing-bearing account, no provider evidence — proof refuses.
    const R2 = '10000000-0000-4000-8000-000000000002', O2 = '20000000-0000-4000-8000-000000000002', F2 = '30000000-0000-4000-8000-000000000002';
    await seed(R2, O2, F2);
    await db.query(`insert into public.subscriptions values ('40000000-0000-4000-8000-000000000002',$1,'sub_fixture','2024-03-01T00:00:00Z')`, [O2]);
    await db.query(`insert into hoopcheck_billing.apple_transactions values ($1,'txn_fixture','orig_fixture',4990,'USD','2024-05-01T00:00:00Z')`, [O2]);
    const w2 = await preserve(R2, O2, F2, null);
    assert.equal(w2.streams.stripe.status, 'unreconciled');
    assert.equal(w2.streams.apple.status, 'unreconciled');
    assert.equal(w2.streams.play.status, 'empty_attested');
    const p2 = await proof(R2, O2, F2);
    assert.equal(p2.verified, false);
    assert.equal(p2.streams.stripe.status, 'unreconciled');
    assert.equal(await count(`select count(*)::int as n from ${proofs} where request_id=$1`, [R2]), 0, 'no proof row while unreconciled');
    assert.equal(await count(`select count(*)::int as n from ${records}`), 2);

    // Case 3: same account with provider evidence — reconciled and verified;
    // re-running the writer is idempotent (still two records, no duplicates).
    const w3 = await preserve(R2, O2, F2, { stripe: { status: 'reconciled', evidence_ref: 'stripe-recon-fixture' }, apple: { status: 'reconciled', evidence_ref: 'apple-recon-fixture' } });
    assert.equal(w3.streams.stripe.status, 'reconciled');
    assert.equal(await count(`select count(*)::int as n from ${records}`), 2, 'writer re-run inserts no duplicates');
    const p3 = await proof(R2, O2, F2);
    assert.equal(p3.verified, true);
    assert.equal(p3.streams.apple.status, 'preserved_reconciled');
    const appleRow = await one(`select amount_minor, financial_period_close::text as close, retention_until::text as until from ${records} where stream='apple'`);
    assert.equal(appleRow.amount_minor, 499, 'milliunits convert to minor only when exact');
    assert.equal(appleRow.close, '2024-12-31');
    assert.equal(appleRow.until, '2031-12-31', 'seven years after the financial period close');
    const proofRow = await one(`select financial_period_close::text as close, retention_expiration::text as until from ${proofs} where request_id=$1`, [R2]);
    assert.equal(proofRow.close, '2024-12-31');
    assert.equal(proofRow.until, '2031-12-31');

    // Case 4: digest drift — a new billing row after preservation breaks the
    // proof with a count mismatch until preservation runs again.
    await db.query(`insert into public.subscriptions values ('40000000-0000-4000-8000-000000000099',$1,'sub_drift','2024-06-01T00:00:00Z')`, [O2]);
    const p4 = await proof(R2, O2, F2);
    assert.equal(p4.verified, false);
    assert.equal(p4.streams.stripe.status, 'count_mismatch');
    await db.query(`delete from public.subscriptions where stripe_subscription_id='sub_drift'`);

    // Case 5: legal hold — a held record with no expiry still verifies, and
    // the purge (once the gate is explicitly enabled in this fixture only)
    // removes due unheld rows and never held rows.
    const R3 = '10000000-0000-4000-8000-000000000003', O3 = '20000000-0000-4000-8000-000000000003', F3 = '30000000-0000-4000-8000-000000000003';
    await seed(R3, O3, F3);
    await db.query(`insert into public.subscriptions values ('40000000-0000-4000-8000-000000000003',$1,'sub_hold','2023-02-01T00:00:00Z')`, [O3]);
    await preserve(R3, O3, F3, { stripe: { status: 'reconciled', evidence_ref: 'stripe-recon-hold' } });
    await db.query(`update ${records} set legal_hold = true, retention_until = null where provider_object_ref = 'sub_hold'`);
    const p5 = await proof(R3, O3, F3);
    assert.equal(p5.verified, true, 'legal hold supersedes the expiry clock');
    await db.query(`update ${gate} set purge_enabled = true`);
    await db.query(`insert into ${records}(subject_ref, stream, record_kind, source_digest, financial_period_close, retention_start, retention_until, legal_hold) values
      ('ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff','stripe','subscriptions','eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee','2017-12-31','2018-01-01', current_date - 1, false),
      ('ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff','stripe','subscriptions','dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd','2017-12-31','2018-01-01', current_date - 1, true)`);
    assert.equal(await count(`select hoopcheck_deletion_private.purge_due_billing_retention_records(100) as n`), 1, 'only the due unheld record purges');
    assert.equal(await count(`select count(*)::int as n from ${records} where source_digest='dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd'`), 1, 'held due record survives');
    assert.equal(await count(`select count(*)::int as n from ${records} where provider_object_ref='sub_hold'`), 1, 'held record with no expiry survives');
    await db.query(`update ${gate} set purge_enabled = false`);

    // Case 6: scope refusals and malformed evidence. Wrong fence, wrong
    // policy and a non-service role are all refused; malformed reconciliation
    // evidence is recorded as unreconciled, never as proof; the store tables
    // and the purge function refuse every ordinary role outright.
    await assert.rejects(proof(R1, O1, '30000000-0000-4000-8000-000000000099'), e => e.code === '42501');
    await assert.rejects(proof(R1, O1, F1, 'hoopcheck-deletion-v0-unreviewed'), e => e.code === '42501');
    await db.query(`select set_config('f5.jwt_role', 'anon', false)`);
    await assert.rejects(proof(R1, O1, F1), e => e.code === '42501');
    await db.query(`select set_config('f5.jwt_role', 'service_role', false)`);
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const sql of [
        `select count(*) from ${records}`,
        `select count(*) from ${proofs}`,
        `select hoopcheck_deletion_private.purge_due_billing_retention_records(1)`,
      ]) {
        await db.exec(`set role ${role}`);
        await assert.rejects(db.query(sql), e => e.code === '42501');
        await db.exec('reset role');
      }
    }
    const R4 = '10000000-0000-4000-8000-000000000004', O4 = '20000000-0000-4000-8000-000000000004', F4 = '30000000-0000-4000-8000-000000000004';
    await seed(R4, O4, F4);
    await db.query(`insert into public.subscriptions values ('40000000-0000-4000-8000-000000000004',$1,'sub_malformed','2024-01-01T00:00:00Z')`, [O4]);
    const wBad = await preserve(R4, O4, F4, []);
    assert.equal(wBad.streams.stripe.status, 'unreconciled', 'malformed evidence never reconciles');
    assert.equal((await proof(R4, O4, F4)).verified, false);

    // Case 7: mixed streams — the p_reconciliation contract the evidence
    // wiring (lib/server/account-deletion-billing-evidence.ts) feeds. With
    // genuine-shaped evidence for every provider stream plus an ambassador
    // balance, all four streams verify, Play included: the SQL accepts Play
    // evidence through the same contract as Stripe/Apple. Without Play
    // evidence — the production posture while no Play provider check
    // exists — the Play stream stays unreconciled and the proof refuses,
    // even when every other stream is reconciled.
    const R5 = '10000000-0000-4000-8000-000000000005', O5 = '20000000-0000-4000-8000-000000000005', F5 = '30000000-0000-4000-8000-000000000005';
    await seed(R5, O5, F5);
    await db.query(`insert into public.subscriptions values ('40000000-0000-4000-8000-000000000005',$1,'sub_mixed','2024-03-01T00:00:00Z')`, [O5]);
    await db.query(`insert into hoopcheck_billing.apple_transactions values ($1,'txn_mixed','orig_mixed',4990,'USD','2024-05-01T00:00:00Z')`, [O5]);
    await db.query(`insert into public.play_memberships values ('50000000-0000-4000-8000-000000000005',$1,'play_mixed','2024-04-01T00:00:00Z')`, [O5]);
    await db.query(`insert into public.ambassador_grants values ('60000000-0000-4000-8000-000000000005',$1,null,'2024-02-01T00:00:00Z')`, [O5]);
    await db.query(`insert into public.ambassador_commissions values ('70000000-0000-4000-8000-000000000005','60000000-0000-4000-8000-000000000005',null,'in_mixed',250,'USD','2024-06-01T00:00:00Z')`, []);
    const wMixedParked = await preserve(R5, O5, F5, { stripe: { status: 'reconciled', evidence_ref: 'stripe-recon:mixed' }, apple: { status: 'reconciled', evidence_ref: 'apple-recon:mixed' } });
    assert.equal(wMixedParked.streams.play.status, 'unreconciled', 'no Play evidence: Play parks even with other streams reconciled');
    assert.equal(wMixedParked.streams.ambassador.status, 'reconciled', 'ambassador reconciles internally');
    assert.equal((await proof(R5, O5, F5)).verified, false, 'proof refuses while Play is unreconciled');
    assert.equal(await count(`select count(*)::int as n from ${proofs} where request_id=$1`, [R5]), 0);
    const wMixed = await preserve(R5, O5, F5, { stripe: { status: 'reconciled', evidence_ref: 'stripe-recon:mixed' }, apple: { status: 'reconciled', evidence_ref: 'apple-recon:mixed' }, play: { status: 'reconciled', evidence_ref: 'play-recon:mixed' } });
    assert.equal(wMixed.streams.play.status, 'reconciled');
    const p7 = await proof(R5, O5, F5);
    assert.equal(p7.verified, true, 'all four streams verified on full evidence');
    assert.equal(p7.streams.play.status, 'preserved_reconciled');
    assert.equal(p7.streams.ambassador.status, 'preserved_reconciled');
    assert.equal(p7.streams.stripe.status, 'preserved_reconciled');
  } finally {
    await db.close();
  }
});
