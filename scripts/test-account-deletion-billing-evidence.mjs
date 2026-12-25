import test from "node:test";
import assert from "node:assert/strict";
import {
  createBillingEvidenceGatherer,
  createSupabaseBillingLedgerReader,
} from "../lib/server/account-deletion-billing-evidence.ts";

// Contract tests for the F5 provider-reconciliation evidence gatherer.
// Provider doubles live ONLY here, at the client-interface boundary; the
// production module constructs real clients from the runtime env and has
// no test path. Every case asserts the fail-closed contract: a stream is
// present in the reconciliation map only on genuine terminal evidence.

const OWNER = "22222222-2222-4222-8222-222222222222";
const totals = (overrides = {}) => ({stripe: 0, apple: 0, play: 0, ambassador: 0, ...overrides});

function makeLedger(overrides = {}) {
  const calls = {stripeLink: 0, appleLinks: 0, playRowCount: 0, playLinks: 0};
  return {
    calls,
    async stripeLink() { calls.stripeLink++; return overrides.stripeLink !== undefined ? overrides.stripeLink : {customerId: "cus_123abc", subscriptionIds: [], checkoutSessionIds: []}; },
    async appleLinks() { calls.appleLinks++; return overrides.appleLinks !== undefined ? overrides.appleLinks : [{originalTransactionId: "orig_1", environment: "Production"}]; },
    async playRowCount() { calls.playRowCount++; return overrides.playRowCount !== undefined ? overrides.playRowCount : 0; },
    async playLinks() { calls.playLinks++; return overrides.playLinks !== undefined ? overrides.playLinks : []; },
  };
}

const PLAY_CLAIM = (overrides = {}) => ({
  fingerprint: "a".repeat(64), credentialEnvelope: "v1.fake-envelope", credentialVersion: 1,
  environment: "production", accountId: "b".repeat(64), ...overrides,
});

function makePlay(overrides = {}) {
  return {
    environment: overrides.environment ?? "production",
    async subscriptionState(claim) {
      if (overrides.subscriptions) return overrides.subscriptions[claim.fingerprint] ?? null;
      return overrides.subscription !== undefined ? overrides.subscription : {state: "SUBSCRIPTION_STATE_EXPIRED", latestOrderId: "GPA.1234-5678", expiryTime: "2025-01-01T00:00:00Z"};
    },
    async orderState() { return overrides.order !== undefined ? overrides.order : {state: "PROCESSED"}; },
  };
}

function makeStripe(overrides = {}) {
  return {
    async listSubscriptions() { return overrides.subscriptions !== undefined ? overrides.subscriptions : [{id: "sub_1", status: "canceled"}]; },
    async listInvoices() { return overrides.invoices !== undefined ? overrides.invoices : [{id: "in_1", status: "paid"}]; },
    async listDisputedCharges() { return overrides.disputedCharges !== undefined ? overrides.disputedCharges : []; },
    async retrieveDispute(id) { return overrides.dispute ?? {id, status: "won"}; },
    async retrieveSubscriptionCustomer() { return overrides.subscriptionCustomer ?? null; },
    async retrieveCheckoutCustomer() { return overrides.checkoutCustomer ?? null; },
  };
}

function makeApple(overrides = {}) {
  return {
    environment: overrides.environment ?? "Production",
    async subscriptionStatus() { return overrides.status !== undefined ? overrides.status : {status: 2}; },
  };
}

const gather = (deps) => createBillingEvidenceGatherer(deps);

test("stripe reconciles only on fully terminal provider state, with a digest evidence ref", async () => {
  const deps = {stripeClient: makeStripe(), appleClient: null, ledger: makeLedger()};
  const {reconciliation, outcomes} = await gather(deps)(OWNER, totals({stripe: 1}));
  assert.equal(outcomes.stripe, "reconciled");
  assert.match(reconciliation.stripe.evidence_ref, /^stripe-recon:[0-9a-f]{64}$/);
  assert.ok(reconciliation.stripe.evidence_ref.length <= 200);
  assert.equal(reconciliation.stripe.status, "reconciled");
  // Deterministic: the same provider state yields the same reference.
  const again = await gather(deps)(OWNER, totals({stripe: 1}));
  assert.equal(again.reconciliation.stripe.evidence_ref, reconciliation.stripe.evidence_ref);
});

test("stripe stays unreconciled when the provider is unreachable or a listing is incomplete", async () => {
  for (const stripeClient of [
    makeStripe({subscriptions: null}),
    makeStripe({invoices: null}),
    {async listSubscriptions() { throw new Error("network down"); }, async listInvoices() { return []; }, async listDisputedCharges() { return []; }, async retrieveDispute() { return null; }, async retrieveSubscriptionCustomer() { return null; }, async retrieveCheckoutCustomer() { return null; }},
  ]) {
    const {reconciliation, outcomes} = await gather({stripeClient, appleClient: null, ledger: makeLedger()})(OWNER, totals({stripe: 2}));
    assert.equal(reconciliation.stripe, undefined);
    assert.equal(outcomes.stripe, "provider_incomplete");
  }
});

test("stripe stays unreconciled on non-terminal subscriptions, open invoices and open disputes", async () => {
  const cases = [
    [{subscriptions: [{id: "sub_1", status: "active"}]}, "subscription_not_terminal"],
    [{subscriptions: [{id: "sub_1", status: "trialing"}]}, "subscription_not_terminal"],
    [{invoices: [{id: "in_1", status: "open"}]}, "invoice_not_terminal"],
    [{disputedCharges: [{disputeId: "dp_1"}], dispute: {id: "dp_1", status: "needs_response"}}, "dispute_open"],
    [{disputedCharges: [{disputeId: "dp_1"}], dispute: {id: "dp_1", status: "lost"}}, "reconciled"],
  ];
  for (const [overrides, expected] of cases) {
    const {reconciliation, outcomes} = await gather({stripeClient: makeStripe(overrides), appleClient: null, ledger: makeLedger()})(OWNER, totals({stripe: 1}));
    assert.equal(outcomes.stripe, expected, JSON.stringify(overrides));
    assert.equal(reconciliation.stripe !== undefined, expected === "reconciled");
  }
});

test("stripe customer resolution falls back to subscription, then checkout session, then refuses", async () => {
  // No customer on the ledger row and no way to resolve one.
  let result = await gather({stripeClient: makeStripe(), appleClient: null, ledger: makeLedger({stripeLink: {customerId: null, subscriptionIds: [], checkoutSessionIds: []}})})(OWNER, totals({stripe: 1}));
  assert.equal(result.outcomes.stripe, "customer_unresolved");
  // Resolved through the subscription's customer.
  result = await gather({stripeClient: makeStripe({subscriptionCustomer: "cus_999xyz"}), appleClient: null, ledger: makeLedger({stripeLink: {customerId: null, subscriptionIds: ["sub_9"], checkoutSessionIds: []}})})(OWNER, totals({stripe: 1}));
  assert.equal(result.outcomes.stripe, "reconciled");
  // Trial-only account: resolved through the checkout session.
  result = await gather({stripeClient: makeStripe({checkoutCustomer: "cus_777xyz", subscriptions: [], invoices: []}), appleClient: null, ledger: makeLedger({stripeLink: {customerId: null, subscriptionIds: [], checkoutSessionIds: ["cs_1"]}})})(OWNER, totals({stripe: 1}));
  assert.equal(result.outcomes.stripe, "reconciled");
  // A malformed stored customer id is never trusted.
  result = await gather({stripeClient: makeStripe(), appleClient: null, ledger: makeLedger({stripeLink: {customerId: "not-a-customer", subscriptionIds: [], checkoutSessionIds: []}})})(OWNER, totals({stripe: 1}));
  assert.equal(result.outcomes.stripe, "customer_unresolved");
});

test("apple reconciles only when every original transaction verifies terminal", async () => {
  const deps = {stripeClient: null, appleClient: makeApple(), ledger: makeLedger()};
  const {reconciliation, outcomes} = await gather(deps)(OWNER, totals({apple: 3}));
  assert.equal(outcomes.apple, "reconciled");
  assert.match(reconciliation.apple.evidence_ref, /^apple-recon:[0-9a-f]{64}$/);
  // Revoked (5) is terminal too.
  const revoked = await gather({stripeClient: null, appleClient: makeApple({status: {status: 5}}), ledger: makeLedger()})(OWNER, totals({apple: 1}));
  assert.equal(revoked.outcomes.apple, "reconciled");
});

test("apple stays unreconciled on unknown transactions, live subscriptions and environment mismatch", async () => {
  const cases = [
    [{status: null}, {}, "transaction_unknown"],
    [{status: {status: 1}}, {}, "subscription_not_terminal"],
    [{status: {status: 4}}, {}, "subscription_not_terminal"],
    [{}, {appleLinks: [{originalTransactionId: "orig_1", environment: "Sandbox"}]}, "environment_mismatch"],
    [{}, {appleLinks: []}, "no_verifiable_transactions"],
    [{}, {appleLinks: null}, "ledger_unavailable"],
  ];
  for (const [appleOverrides, ledgerOverrides, expected] of cases) {
    const {reconciliation, outcomes} = await gather({stripeClient: null, appleClient: makeApple(appleOverrides), ledger: makeLedger(ledgerOverrides)})(OWNER, totals({apple: 1}));
    assert.equal(outcomes.apple, expected, expected);
    assert.equal(reconciliation.apple, undefined);
  }
});

test("play without a configured client is never reconciled: the local ledger is checked, the stream stays parked", async () => {
  // Ledger consistent with the inventory — still unreconciled, because no
  // genuine provider check runs without a configured client.
  let result = await gather({stripeClient: null, appleClient: null, playClient: null, ledger: makeLedger({playRowCount: 3})})(OWNER, totals({play: 3}));
  assert.equal(result.outcomes.play, "provider_unavailable");
  assert.equal(result.reconciliation.play, undefined);
  // Ledger diverged from the inventory — also unreconciled, distinctly.
  result = await gather({stripeClient: null, appleClient: null, playClient: null, ledger: makeLedger({playRowCount: 2})})(OWNER, totals({play: 3}));
  assert.equal(result.outcomes.play, "ledger_diverged");
  assert.equal(result.reconciliation.play, undefined);
  // Ledger unreadable.
  result = await gather({stripeClient: null, appleClient: null, playClient: null, ledger: makeLedger({playRowCount: null})})(OWNER, totals({play: 3}));
  assert.equal(result.outcomes.play, "ledger_unavailable");
  // Empty stream: no ledger read at all.
  const ledger = makeLedger();
  result = await gather({stripeClient: null, appleClient: null, playClient: null, ledger})(OWNER, totals());
  assert.equal(result.outcomes.play, "not_required");
  assert.equal(ledger.calls.playRowCount, 0);
});

test("play reconciles only on fully terminal provider state, with a digest evidence ref", async () => {
  const deps = {stripeClient: null, appleClient: null, playClient: makePlay(), ledger: makeLedger({playLinks: [PLAY_CLAIM()]})};
  const {reconciliation, outcomes} = await gather(deps)(OWNER, totals({play: 5}));
  assert.equal(outcomes.play, "reconciled");
  assert.match(reconciliation.play.evidence_ref, /^play-recon:[0-9a-f]{64}$/);
  assert.ok(reconciliation.play.evidence_ref.length <= 200);
  assert.equal(reconciliation.play.status, "reconciled");
  // Deterministic: the same provider state yields the same reference.
  const again = await gather(deps)(OWNER, totals({play: 5}));
  assert.equal(again.reconciliation.play.evidence_ref, reconciliation.play.evidence_ref);
  // A refunded order is settled too, and a lapsed cancellation is terminal.
  const refunded = await gather({stripeClient: null, appleClient: null, playClient: makePlay({order: {state: "REFUNDED"}}), ledger: makeLedger({playLinks: [PLAY_CLAIM()]})})(OWNER, totals({play: 1}));
  assert.equal(refunded.outcomes.play, "reconciled");
  const lapsed = await gather({stripeClient: null, appleClient: null, playClient: makePlay({subscription: {state: "SUBSCRIPTION_STATE_CANCELED", latestOrderId: "GPA.9", expiryTime: "2020-06-01T00:00:00Z"}}), ledger: makeLedger({playLinks: [PLAY_CLAIM()]})})(OWNER, totals({play: 1}));
  assert.equal(lapsed.outcomes.play, "reconciled");
});

test("play stays unreconciled on live, unknown or unverifiable provider state", async () => {
  const cases = [
    [{subscription: {state: "SUBSCRIPTION_STATE_ACTIVE", latestOrderId: "GPA.1", expiryTime: "2999-01-01T00:00:00Z"}}, {}, "subscription_not_terminal"],
    [{subscription: {state: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", latestOrderId: "GPA.1", expiryTime: "2999-01-01T00:00:00Z"}}, {}, "subscription_not_terminal"],
    // Canceled but the entitlement has not lapsed yet.
    [{subscription: {state: "SUBSCRIPTION_STATE_CANCELED", latestOrderId: "GPA.1", expiryTime: "2999-01-01T00:00:00Z"}}, {}, "subscription_not_terminal"],
    [{subscription: null}, {}, "transaction_unknown"],
    [{subscription: {state: "SUBSCRIPTION_STATE_SOMETHING_NEW", latestOrderId: "GPA.1", expiryTime: "2020-01-01T00:00:00Z"}}, {}, "transaction_unknown"],
    [{subscription: {state: "SUBSCRIPTION_STATE_EXPIRED", latestOrderId: null, expiryTime: "2025-01-01T00:00:00Z"}}, {}, "provider_incomplete"],
    [{order: null}, {}, "provider_incomplete"],
    [{order: {state: "PENDING"}}, {}, "order_not_terminal"],
    [{}, {playLinks: [PLAY_CLAIM({environment: "test"})]}, "environment_mismatch"],
    [{}, {playLinks: null}, "ledger_unavailable"],
  ];
  for (const [playOverrides, ledgerOverrides, expected] of cases) {
    const deps = {stripeClient: null, appleClient: null, playClient: makePlay(playOverrides), ledger: makeLedger({playLinks: [PLAY_CLAIM()], ...ledgerOverrides})};
    const {reconciliation, outcomes} = await gather(deps)(OWNER, totals({play: 2}));
    assert.equal(outcomes.play, expected, JSON.stringify(playOverrides) + " " + expected);
    assert.equal(reconciliation.play, undefined);
  }
  // A provider error (the client throws) is unreconciled and retryable:
  // the stream is simply absent, and a later tick re-gathers fresh.
  const throwing = {
    environment: "production",
    async subscriptionState() { throw new Error("api down"); },
    async orderState() { return {state: "PROCESSED"}; },
  };
  const {reconciliation, outcomes} = await gather({stripeClient: null, appleClient: null, playClient: throwing, ledger: makeLedger({playLinks: [PLAY_CLAIM()]})})(OWNER, totals({play: 1}));
  assert.equal(outcomes.play, "transaction_unknown");
  assert.equal(reconciliation.play, undefined);
  // One non-terminal claim among terminal ones parks the whole stream.
  const two = await gather({
    stripeClient: null, appleClient: null,
    playClient: makePlay({subscriptions: {
      ["a".repeat(64)]: {state: "SUBSCRIPTION_STATE_EXPIRED", latestOrderId: "GPA.1", expiryTime: "2025-01-01T00:00:00Z"},
      ["c".repeat(64)]: {state: "SUBSCRIPTION_STATE_ACTIVE", latestOrderId: "GPA.2", expiryTime: "2999-01-01T00:00:00Z"},
    }}),
    ledger: makeLedger({playLinks: [PLAY_CLAIM(), PLAY_CLAIM({fingerprint: "c".repeat(64)})]}),
  })(OWNER, totals({play: 4}));
  assert.equal(two.outcomes.play, "subscription_not_terminal");
  assert.equal(two.reconciliation.play, undefined);
});

test("play with a configured client but no claimed purchases keeps the fail-closed recount outcome", async () => {
  // Non-purchase bookkeeping only: nothing exists for Google to verify,
  // and the ledger alone is never evidence.
  let result = await gather({stripeClient: null, appleClient: null, playClient: makePlay(), ledger: makeLedger({playLinks: [], playRowCount: 2})})(OWNER, totals({play: 2}));
  assert.equal(result.outcomes.play, "provider_unavailable");
  assert.equal(result.reconciliation.play, undefined);
  result = await gather({stripeClient: null, appleClient: null, playClient: makePlay(), ledger: makeLedger({playLinks: [], playRowCount: 1})})(OWNER, totals({play: 2}));
  assert.equal(result.outcomes.play, "ledger_diverged");
  assert.equal(result.reconciliation.play, undefined);
});

test("ambassador is left to the internal ledger proof, untouched by the gatherer", async () => {
  const ledger = makeLedger();
  const {reconciliation, outcomes} = await gather({stripeClient: null, appleClient: null, ledger})(OWNER, totals({ambassador: 4}));
  assert.equal(outcomes.ambassador, "internal_ledger");
  assert.deepEqual(reconciliation, {});
  assert.equal(ledger.calls.stripeLink + ledger.calls.appleLinks + ledger.calls.playRowCount, 0);
});

test("unconfigured providers short-circuit before any ledger or provider read", async () => {
  const ledger = makeLedger();
  const {reconciliation, outcomes} = await gather({stripeClient: null, appleClient: null, ledger})(OWNER, totals({stripe: 1, apple: 2}));
  assert.equal(outcomes.stripe, "provider_not_configured");
  assert.equal(outcomes.apple, "provider_not_configured");
  assert.deepEqual(reconciliation, {});
  assert.equal(ledger.calls.stripeLink, 0);
  assert.equal(ledger.calls.appleLinks, 0);
});

test("mixed streams: only the genuinely evidenced stream is reconciled", async () => {
  const deps = {
    stripeClient: makeStripe(),
    appleClient: makeApple({status: null}),
    ledger: makeLedger({playRowCount: 1}),
  };
  const {reconciliation, outcomes} = await gather(deps)(OWNER, totals({stripe: 1, apple: 1, play: 1, ambassador: 2}));
  assert.deepEqual(Object.keys(reconciliation), ["stripe"]);
  assert.equal(outcomes.apple, "transaction_unknown");
  assert.equal(outcomes.play, "provider_unavailable");
  assert.equal(outcomes.ambassador, "internal_ledger");
});

test("supabase ledger reader maps rows, and fails closed on any read error", async () => {
  const tables = {
    subscriptions: {data: [{stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1"}], error: null},
    stripe_trial_claims: {data: [{checkout_session_id: "cs_1"}, {checkout_session_id: null}], error: null},
    apple_memberships: {data: [{original_transaction_id: "orig_1", environment: "Sandbox"}], error: null},
    play_purchase_claims: {data: [{fingerprint: "c".repeat(64), credential_envelope: "v1.env", credential_version: 1, environment: "production", account_id: "d".repeat(64)}], error: null},
  };
  const counts = {play_memberships: 1, play_purchase_claims: 0, play_purchase_intents: 2, play_purchase_replacements: 0, play_fulfillments: 0, play_token_supersessions: 0, play_account_regions: 0};
  const admin = {
    from(table) {
      return {
        select() { return this; },
        eq() {
          if (table in counts) {
            // Awaitable for the count reads (playRowCount) and still
            // chainable to .limit() for the row reads (playLinks).
            const counted = Promise.resolve({error: null, count: counts[table]});
            return {limit: () => Promise.resolve(tables[table] ?? {data: null, error: {message: "missing"}}), then: counted.then.bind(counted), catch: counted.catch.bind(counted)};
          }
          return this;
        },
        limit() { return Promise.resolve(tables[table] ?? {data: null, error: {message: "missing"}}); },
      };
    },
  };
  const reader = createSupabaseBillingLedgerReader(admin);
  assert.deepEqual(await reader.stripeLink(OWNER), {customerId: "cus_1", subscriptionIds: ["sub_1"], checkoutSessionIds: ["cs_1"]});
  assert.deepEqual(await reader.appleLinks(OWNER), [{originalTransactionId: "orig_1", environment: "Sandbox"}]);
  assert.deepEqual(await reader.playLinks(OWNER), [{fingerprint: "c".repeat(64), credentialEnvelope: "v1.env", credentialVersion: 1, environment: "production", accountId: "d".repeat(64)}]);
  assert.equal(await reader.playRowCount(OWNER), 3);
  const broken = createSupabaseBillingLedgerReader({from() { throw new Error("down"); }});
  await assert.rejects(broken.stripeLink(OWNER));
  const erroring = createSupabaseBillingLedgerReader({
    from() { return {select() { return this; }, eq() { return this; }, limit() { return Promise.resolve({data: null, error: {message: "x"}}); }}; },
  });
  assert.equal(await erroring.stripeLink(OWNER), null);
  assert.equal(await erroring.appleLinks(OWNER), null);
  assert.equal(await erroring.playLinks(OWNER), null);
});
