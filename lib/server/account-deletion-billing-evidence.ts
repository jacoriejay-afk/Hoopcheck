// Provider-reconciliation evidence for account-deletion step 5 (F5 wiring).
//
// preserveBilling (account-deletion-production-scope.ts) confirms step 5
// only on a verified retention proof, and the proof function
// (supabase/candidates/appstore_deletion_billing_retention_proof_review_only.sql)
// reconciles a non-empty provider stream only when the preserve call carries
// per-stream evidence: p_reconciliation -> <stream> -> {status:"reconciled",
// evidence_ref}. This module gathers that evidence from the genuine provider
// state for the exact account, immediately before the preserve call.
//
// Fail-closed rules (no exceptions):
// - A stream is reconciled only on positive provider evidence read in this
//   invocation: every provider object for the account in a terminal state.
//   Anything else — no credential configured, credential bound to the wrong
//   deployment, customer unresolvable, provider unreachable, listing
//   incomplete, any object non-terminal or unknown — leaves the stream OUT
//   of the returned map, which the SQL records as "unreconciled". The step
//   then parks and a later worker tick retries; gathering is read-only, so
//   a retry after a partial failure has no side effects to undo.
// - Evidence is never fabricated and never inferred from the local ledger.
//   The only value that leaves this module per reconciled stream is an
//   opaque digest reference ("<stream>-recon:" + sha256 of the canonical
//   evidence summary). No provider payload, customer id or transaction id
//   is logged or persisted; the digest is what the retention proof stores
//   as its evidence_ref.
// - The ambassador stream is deliberately NOT gathered here: the preserve
//   function reconciles it internally against the internal ledger sums.
// - Google Play reconciles only through the genuine Play Developer API
//   client below (androidpublisher subscriptionsv2 + orders), and only
//   when every claimed purchase for the account verifies terminal. There
//   is no Play developer account today (organization creation is held for
//   a D-U-N-S number) and no Play credential exists in any worker
//   environment, so in practice that client is never built: the gatherer
//   then performs the one verification that IS possible — the local
//   ledger recount against the inventory total — and still returns the
//   stream unreconciled, with the outcome recorded as
//   "provider_unavailable" (ledger consistent) or "ledger_diverged".
//   Evidence is never synthesized from the ledger under any
//   configuration; a non-empty Play stream parks at step 5 until the
//   genuine check can run, never by an attestation invented locally.
//
// Credential homes (read lazily from the worker's private runtime env at
// each invocation; importing this module reads nothing and calls nothing):
// - Stripe: STRIPE_SECRET_KEY in the deletion worker environments
//   (hoopcheck-privacy-isolated / hoopcheck-privacy-production), bound to
//   the worker's project exactly like the scope binding: the production
//   project requires a live key, the isolated project a test key (key mode
//   via lib/stripe-key-mode.ts). A restricted key (rk_) with read access
//   to subscriptions, invoices, charges and disputes is sufficient.
// - Apple: the existing App Store Server API configuration —
//   APPLE_IAP_ENABLED / APPLE_IAP_ENVIRONMENT / APPLE_IAP_KEY_ID /
//   APPLE_IAP_ISSUER_ID / APPLE_IAP_PRIVATE_KEY — the same env contract as
//   lib/server/apple/proofs.ts (which this module cannot import: it is a
//   Next server-only module and the deletion worker runs in plain Node).
//   The verified-status check below mirrors proofs.ts currentStatus: the
//   response envelope and both signed payloads are verified against the
//   pinned Apple trust roots in lib/server/apple/certs before any status
//   is believed.
// - Play: the Google Play Developer API service account and the
//   purchase-token vault keys — HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL /
//   HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY (the existing Play
//   verification contract, lib/server/play/production-verification.ts) and
//   HOOPCHECK_PLAY_TOKEN_ENCRYPTION_KEY /
//   HOOPCHECK_PLAY_TOKEN_INDEX_KEY (lib/server/play/token-vault.ts) —
//   bound to the worker's project exactly like Stripe: the production
//   project evidences production purchases, the isolated project
//   license-test purchases. The package is the pinned PLAY_PACKAGE
//   constant (lib/billing/play-products.ts), never env-supplied. None of
//   these credentials exist in any environment today (no Play developer
//   account — see above), so the client is never built and the stream
//   behaves exactly as it did before the client existed.
import {createDecipheriv, createHash, createHmac, createPrivateKey, sign, timingSafeEqual, X509Certificate} from "node:crypto";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import type {SupabaseClient} from "@supabase/supabase-js";
import {APPLE_APP_ID, APPLE_BUNDLE_ID} from "../billing/apple-products.ts";
import {PLAY_PACKAGE} from "../billing/play-products.ts";
import {getStripeKeyMode} from "../stripe-key-mode.ts";

export type BillingStream = "stripe" | "apple" | "play" | "ambassador";
export type StreamTotals = Record<BillingStream, number>;
export type ReconciliationEvidence = Partial<Record<"stripe" | "apple" | "play", {status: "reconciled"; evidence_ref: string}>>;

export interface BillingEvidenceResult {
  // The exact p_reconciliation payload for the preserve RPC (reconciled
  // streams only). Empty when nothing could be evidenced.
  reconciliation: ReconciliationEvidence;
  // Diagnostic outcome per stream ("reconciled", "not_required",
  // "provider_not_configured", ...). Returned for tests and caller
  // diagnostics only: callers must not log or persist it, and the scope
  // discards it — the durable record is the proof's own stream statuses.
  outcomes: Record<BillingStream, string>;
}

// ---------------------------------------------------------------------------
// Provider client interfaces. Production implementations are built lazily
// from the runtime env (see below); tests substitute doubles at exactly
// this boundary. A null return from any method means "could not obtain a
// complete, trustworthy answer" and always resolves to unreconciled.
// ---------------------------------------------------------------------------
export interface StripeEvidenceClient {
  listSubscriptions(customer: string): Promise<Array<{id: string; status: string}> | null>;
  listInvoices(customer: string): Promise<Array<{id: string; status: string}> | null>;
  listDisputedCharges(customer: string): Promise<Array<{disputeId: string}> | null>;
  retrieveDispute(id: string): Promise<{id: string; status: string} | null>;
  retrieveSubscriptionCustomer(id: string): Promise<string | null>;
  retrieveCheckoutCustomer(sessionId: string): Promise<string | null>;
}

export interface AppleEvidenceClient {
  readonly environment: string;
  // Verified App Store subscription status (1 active, 2 expired,
  // 3 billing retry, 4 grace period, 5 revoked) for one original
  // transaction id bound to the exact account, or null when Apple cannot
  // verify it (unknown transaction, identity mismatch, outage).
  subscriptionStatus(originalTransactionId: string, ownerId: string): Promise<{status: number} | null>;
}

// One Play purchase claim from the local ledger: the sealed purchase-token
// envelope and its keyed fingerprint (raw purchase tokens never reach the
// database — lib/server/play/token-vault.ts). The production client opens
// the envelope server-side; the raw token never leaves it.
export interface PlayPurchaseClaim {
  fingerprint: string;
  credentialEnvelope: string;
  credentialVersion: number;
  environment: string;
  accountId: string;
}

export interface PlayEvidenceClient {
  readonly environment: string;
  // Verified Play subscription state for one claimed purchase, bound to
  // the exact account (the subscriptionsv2 payload's obfuscated external
  // account id must equal the claim's recorded account id), or null when
  // Google cannot verify it (unsealable credential, unknown token,
  // identity mismatch, outage). state is the raw subscriptionState;
  // expiryTime is the latest line-item expiry (RFC 3339) or null.
  subscriptionState(claim: PlayPurchaseClaim, ownerId: string): Promise<{state: string; latestOrderId: string | null; expiryTime: string | null} | null>;
  // Verified order state (PENDING / PROCESSED / CANCELED /
  // PARTIALLY_REFUNDED / REFUNDED) for one order id, or null when it
  // cannot be verified.
  orderState(orderId: string): Promise<{state: string} | null>;
}

export interface BillingLedgerReader {
  // The account's Stripe linkage from the local ledger, or null on any
  // read failure. checkoutSessionIds covers trial-only accounts that never
  // produced a subscriptions row.
  stripeLink(ownerId: string): Promise<{customerId: string | null; subscriptionIds: string[]; checkoutSessionIds: string[]} | null>;
  // The account's Apple original transaction ids with their recorded
  // environment, or null on any read failure.
  appleLinks(ownerId: string): Promise<Array<{originalTransactionId: string; environment: string}> | null>;
  // Total Play rows for the account across the seven inventory tables, or
  // null on any read failure. Used only for the local consistency check;
  // it can never reconcile the stream (see the header).
  playRowCount(ownerId: string): Promise<number | null>;
  // The account's Play purchase claims (sealed token envelopes), or null
  // on any read failure.
  playLinks(ownerId: string): Promise<PlayPurchaseClaim[] | null>;
}

export interface BillingEvidenceDeps {
  stripeClient: StripeEvidenceClient | null;
  appleClient: AppleEvidenceClient | null;
  playClient: PlayEvidenceClient | null;
  ledger: BillingLedgerReader;
}

const digestRef = (stream: string, canonical: unknown): string =>
  stream + "-recon:" + createHash("sha256").update(JSON.stringify(canonical)).digest("hex");

const TERMINAL_STRIPE_SUBSCRIPTIONS = new Set(["canceled", "incomplete_expired"]);
const TERMINAL_STRIPE_INVOICES = new Set(["paid", "void", "uncollectible"]);
const TERMINAL_STRIPE_DISPUTES = new Set(["won", "lost", "closed", "warning_closed", "charge_refunded"]);
const TERMINAL_APPLE_STATUSES = new Set([2, 5]);

async function gatherStripe(
  deps: BillingEvidenceDeps, ownerId: string,
): Promise<{status: "reconciled"; evidence_ref: string} | string> {
  const client = deps.stripeClient;
  if (!client) return "provider_not_configured";
  const link = await deps.ledger.stripeLink(ownerId).catch(() => null);
  if (!link) return "ledger_unavailable";
  let customer = link.customerId;
  if (customer !== null && !/^cus_[A-Za-z0-9]+$/.test(customer)) return "customer_unresolved";
  if (customer === null) {
    for (const id of link.subscriptionIds) {
      customer = await client.retrieveSubscriptionCustomer(id).catch(() => null);
      if (customer) break;
    }
  }
  if (customer === null) {
    for (const id of link.checkoutSessionIds) {
      customer = await client.retrieveCheckoutCustomer(id).catch(() => null);
      if (customer) break;
    }
  }
  if (!customer || !/^cus_[A-Za-z0-9]+$/.test(customer)) return "customer_unresolved";
  const [subscriptions, invoices, disputedCharges] = await Promise.all([
    client.listSubscriptions(customer).catch(() => null),
    client.listInvoices(customer).catch(() => null),
    client.listDisputedCharges(customer).catch(() => null),
  ]);
  if (!subscriptions || !invoices || !disputedCharges) return "provider_incomplete";
  if (subscriptions.some((s) => !TERMINAL_STRIPE_SUBSCRIPTIONS.has(s.status))) return "subscription_not_terminal";
  if (invoices.some((i) => !TERMINAL_STRIPE_INVOICES.has(i.status))) return "invoice_not_terminal";
  const disputes: Array<{id: string; status: string}> = [];
  for (const charge of disputedCharges) {
    const dispute = await client.retrieveDispute(charge.disputeId).catch(() => null);
    if (!dispute) return "provider_incomplete";
    if (!TERMINAL_STRIPE_DISPUTES.has(dispute.status)) return "dispute_open";
    disputes.push(dispute);
  }
  return {
    status: "reconciled",
    evidence_ref: digestRef("stripe", {
      customer,
      subscriptions: subscriptions.map((s) => s.id + ":" + s.status).sort(),
      invoices: invoices.map((i) => i.id + ":" + i.status).sort(),
      disputes: disputes.map((d) => d.id + ":" + d.status).sort(),
    }),
  };
}

async function gatherApple(
  deps: BillingEvidenceDeps, ownerId: string,
): Promise<{status: "reconciled"; evidence_ref: string} | string> {
  const client = deps.appleClient;
  if (!client) return "provider_not_configured";
  const links = await deps.ledger.appleLinks(ownerId).catch(() => null);
  if (!links) return "ledger_unavailable";
  if (links.length === 0) return "no_verifiable_transactions";
  if (links.some((link) => link.environment !== client.environment)) return "environment_mismatch";
  const originals = [...new Set(links.map((link) => link.originalTransactionId))].sort();
  const verified: Array<{id: string; status: number}> = [];
  for (const original of originals) {
    const result = await client.subscriptionStatus(original, ownerId).catch(() => null);
    if (!result) return "transaction_unknown";
    if (!TERMINAL_APPLE_STATUSES.has(result.status)) return "subscription_not_terminal";
    verified.push({id: original, status: result.status});
  }
  return {
    status: "reconciled",
    evidence_ref: digestRef("apple", {environment: client.environment, transactions: verified}),
  };
}

const TERMINAL_PLAY_ORDERS = new Set(["PROCESSED", "CANCELED", "REFUNDED", "PARTIALLY_REFUNDED"]);
const NONTERMINAL_PLAY_SUBSCRIPTIONS = new Set([
  "SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD",
  "SUBSCRIPTION_STATE_ON_HOLD", "SUBSCRIPTION_STATE_PAUSED", "SUBSCRIPTION_STATE_PENDING",
]);

async function gatherPlay(
  deps: BillingEvidenceDeps, ownerId: string, total: number,
): Promise<{status: "reconciled"; evidence_ref: string} | string> {
  const client = deps.playClient ?? null;
  if (!client) {
    // No Play provider client is configured in this runtime (no Play
    // developer account or credential exists — see the header). The local
    // ledger recount is the only verification possible; either way the
    // stream stays unreconciled — the outcome string records which case
    // held. No attestation is synthesized from the ledger.
    const count = await deps.ledger.playRowCount(ownerId).catch(() => null);
    if (count === null) return "ledger_unavailable";
    return count === total ? "provider_unavailable" : "ledger_diverged";
  }
  const links = await deps.ledger.playLinks(ownerId).catch(() => null);
  if (!links) return "ledger_unavailable";
  if (links.length === 0) {
    // The stream's rows are non-purchase bookkeeping only (intents,
    // regions): no claimed purchase exists for Google to verify, and the
    // ledger alone is never evidence. Keep the fail-closed recount
    // outcome rather than attesting from it.
    const count = await deps.ledger.playRowCount(ownerId).catch(() => null);
    if (count === null) return "ledger_unavailable";
    return count === total ? "provider_unavailable" : "ledger_diverged";
  }
  if (links.some((link) => link.environment !== client.environment)) return "environment_mismatch";
  const claims = [...new Map(links.map((link) => [link.fingerprint, link])).values()]
    .sort((a, b) => (a.fingerprint < b.fingerprint ? -1 : 1));
  const verified: Array<{fingerprint: string; state: string; expiryTime: string | null; orderId: string; orderState: string}> = [];
  for (const claim of claims) {
    const subscription = await client.subscriptionState(claim, ownerId).catch(() => null);
    if (!subscription) return "transaction_unknown";
    if (subscription.state === "SUBSCRIPTION_STATE_CANCELED") {
      // Canceled stops renewal but the entitlement runs to expiry; only a
      // lapsed expiry is terminal.
      if (!subscription.expiryTime || !Number.isFinite(Date.parse(subscription.expiryTime)) || Date.parse(subscription.expiryTime) > Date.now())
        return "subscription_not_terminal";
    } else if (subscription.state !== "SUBSCRIPTION_STATE_EXPIRED" && subscription.state !== "SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED") {
      return NONTERMINAL_PLAY_SUBSCRIPTIONS.has(subscription.state) ? "subscription_not_terminal" : "transaction_unknown";
    }
    if (!subscription.latestOrderId) return "provider_incomplete";
    const order = await client.orderState(subscription.latestOrderId).catch(() => null);
    if (!order) return "provider_incomplete";
    if (!TERMINAL_PLAY_ORDERS.has(order.state)) return "order_not_terminal";
    verified.push({fingerprint: claim.fingerprint, state: subscription.state, expiryTime: subscription.expiryTime, orderId: subscription.latestOrderId, orderState: order.state});
  }
  return {
    status: "reconciled",
    evidence_ref: digestRef("play", {environment: client.environment, claims: verified}),
  };
}

export function createBillingEvidenceGatherer(deps: BillingEvidenceDeps) {
  // Never throws: every failure mode resolves to the stream being absent
  // from the reconciliation map (recorded "unreconciled" by the SQL), so a
  // provider outage parks only the affected stream's step-5 confirmation
  // and the worker's existing retry/backoff re-gathers fresh evidence on a
  // later tick. Gathering is read-only end to end.
  return async (ownerId: string, totals: StreamTotals): Promise<BillingEvidenceResult> => {
    const reconciliation: ReconciliationEvidence = {};
    const outcomes: Record<BillingStream, string> = {
      stripe: "not_required", apple: "not_required", play: "not_required", ambassador: "not_required",
    };
    if (totals.stripe > 0) {
      const result = await gatherStripe(deps, ownerId).catch(() => "provider_incomplete" as const);
      if (typeof result === "string") outcomes.stripe = result;
      else { reconciliation.stripe = result; outcomes.stripe = "reconciled"; }
    }
    if (totals.apple > 0) {
      const result = await gatherApple(deps, ownerId).catch(() => "provider_incomplete" as const);
      if (typeof result === "string") outcomes.apple = result;
      else { reconciliation.apple = result; outcomes.apple = "reconciled"; }
    }
    if (totals.play > 0) {
      const result = await gatherPlay(deps, ownerId, totals.play).catch(() => "provider_incomplete" as const);
      if (typeof result === "string") outcomes.play = result;
      else { reconciliation.play = result; outcomes.play = "reconciled"; }
    }
    if (totals.ambassador > 0) outcomes.ambassador = "internal_ledger";
    return {reconciliation, outcomes};
  };
}

// ---------------------------------------------------------------------------
// Production wiring. Everything below is constructed lazily per gather, in
// the deletion worker's private runtime only, mirroring the scope's design
// rules. The SDKs are dynamic imports so that merely loading this module
// (CI fixtures, contract tests) never requires them to be installed.
// ---------------------------------------------------------------------------

interface StripeSdkSurface {
  subscriptions: {
    list(params: Record<string, unknown>): Promise<{data: Array<{id: string; status: string}>; has_more: boolean}>;
    retrieve(id: string): Promise<{customer: unknown}>;
  };
  invoices: {
    list(params: Record<string, unknown>): Promise<{data: Array<{id: string; status: string}>; has_more: boolean}>;
  };
  charges: {
    list(params: Record<string, unknown>): Promise<{data: Array<{id: string; disputed?: boolean; dispute?: unknown}>; has_more: boolean}>;
  };
  disputes: {retrieve(id: string): Promise<{id: string; status: string}>};
  checkout: {sessions: {retrieve(id: string): Promise<{customer: unknown}>}};
}

async function listAllPages<T extends {id: string}>(
  page: (startingAfter?: string) => Promise<{data: T[]; has_more: boolean}>,
): Promise<T[] | null> {
  const items: T[] = [];
  let after: string | undefined;
  for (let i = 0; i < 10; i++) {
    const batch = await page(after);
    items.push(...batch.data);
    if (!batch.has_more) return items;
    after = batch.data.at(-1)?.id;
    if (!after) return null;
  }
  return null;
}

const customerIdOf = (value: unknown): string | null =>
  typeof value === "string" && /^cus_[A-Za-z0-9]+$/.test(value) ? value : null;

async function buildStripeClient(env: NodeJS.ProcessEnv): Promise<StripeEvidenceClient | null> {
  const key = env.STRIPE_SECRET_KEY;
  if (!key) return null;
  // Deployment binding for the worker context: the scope's project binding
  // decides which key mode is genuine here (production project = live key,
  // isolated project = test key). Any other combination is not evidence.
  const mode = getStripeKeyMode(key);
  const ref = env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF;
  if (ref === "ucbdceaieyenljcwlhnj" ? mode !== "live" : ref === "oibsppyngtbfaitlxlvl" ? mode !== "test" : true) return null;
  try {
    const {default: Stripe} = (await import("stripe")) as unknown as {default: new (key: string, config: Record<string, unknown>) => StripeSdkSurface};
    const stripe = new Stripe(key, {timeout: 10000, maxNetworkRetries: 0});
    const listFor = (kind: "subscriptions" | "invoices" | "charges", customer: string) =>
      listAllPages((after) => stripe[kind].list({customer, ...(kind === "subscriptions" ? {status: "all"} : {}), limit: 100, ...(after ? {starting_after: after} : {})}) as Promise<{data: Array<{id: string; status: string}>; has_more: boolean}>);
    return {
      async listSubscriptions(customer) {
        const items = await listFor("subscriptions", customer);
        return items?.map((s) => ({id: s.id, status: s.status})) ?? null;
      },
      async listInvoices(customer) {
        const items = await listFor("invoices", customer);
        return items?.map((i) => ({id: i.id, status: i.status})) ?? null;
      },
      async listDisputedCharges(customer) {
        const items = await listAllPages((after) => stripe.charges.list({customer, limit: 100, ...(after ? {starting_after: after} : {})}));
        if (!items) return null;
        const disputed: Array<{disputeId: string}> = [];
        for (const charge of items) {
          if (charge.disputed !== true) continue;
          const disputeId = typeof charge.dispute === "string" ? charge.dispute
            : charge.dispute && typeof charge.dispute === "object" ? (charge.dispute as {id?: unknown}).id : null;
          if (typeof disputeId !== "string" || !disputeId) return null;
          disputed.push({disputeId});
        }
        return disputed;
      },
      async retrieveDispute(id) {
        const dispute = await stripe.disputes.retrieve(id);
        return dispute && typeof dispute.status === "string" ? {id: dispute.id, status: dispute.status} : null;
      },
      async retrieveSubscriptionCustomer(id) {
        const subscription = await stripe.subscriptions.retrieve(id);
        return customerIdOf(subscription?.customer);
      },
      async retrieveCheckoutCustomer(sessionId) {
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        return customerIdOf(session?.customer);
      },
    };
  } catch {
    return null;
  }
}

// Apple trust roots, mirrored from lib/server/apple/proofs.ts (same pinned
// certificates and fingerprints; proofs.ts itself is server-only and cannot
// be imported by the worker). Any drift or expiry fails closed.
const APPLE_ROOT_FINGERPRINTS: Record<string, string> = {
  "AppleIncRootCertificate.cer": "b0b1730ecbc7ff4505142c49f1295e6eda6bcaed7e2c68c5be91b5a11001f024",
  "AppleRootCA-G2.cer": "c2b9b042dd57830e7d117dac55ac8ae19407d38e41d88e41d88f3215bc3a890444a050",
  "AppleRootCA-G3.cer": "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179",
};

function appleTrustRoots(): Buffer[] {
  return Object.entries(APPLE_ROOT_FINGERPRINTS).map(([name, fingerprint]) => {
    const der = readFileSync(join(process.cwd(), "lib/server/apple/certs", name));
    const certificate = new X509Certificate(der);
    if (createHash("sha256").update(der).digest("hex") !== fingerprint || !certificate.ca || !certificate.verify(certificate.publicKey) || Date.parse(certificate.validTo) <= Date.now())
      throw new Error("Apple trust roots unavailable.");
    return der;
  });
}

async function deadline<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Apple verification timed out.")), 20000); })]);
  } finally {
    clearTimeout(timer);
  }
}

interface AppleSdkSurface {
  client: {getAllSubscriptionStatuses(original: string): Promise<unknown>};
  verifier: {
    verifyAndDecodeTransaction(signed: string): Promise<Record<string, unknown>>;
    verifyAndDecodeRenewalInfo(signed: string): Promise<Record<string, unknown>>;
  };
  environment: string;
}

async function buildAppleSdk(env: NodeJS.ProcessEnv): Promise<AppleSdkSurface | null> {
  const environmentName = env.APPLE_IAP_ENVIRONMENT;
  if (env.APPLE_IAP_ENABLED !== "true" || (environmentName !== "Production" && environmentName !== "Sandbox")) return null;
  const keyId = env.APPLE_IAP_KEY_ID || "", issuerId = env.APPLE_IAP_ISSUER_ID || "";
  if (!/^[A-Z0-9]{10}$/.test(keyId) || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(issuerId)) return null;
  const rawKey = (env.APPLE_IAP_PRIVATE_KEY || "").trim().replace(/\\n/g, "\n");
  if (!rawKey.startsWith("-----BEGIN PRIVATE KEY-----") || !rawKey.endsWith("-----END PRIVATE KEY-----")) return null;
  try {
    const library = (await import("@apple/app-store-server-library")) as unknown as {
      AppStoreServerAPIClient: new (key: string, keyId: string, issuerId: string, bundleId: string, environment: unknown) => AppleSdkSurface["client"];
      SignedDataVerifier: new (roots: Buffer[], online: boolean, environment: unknown, bundleId: string, appAppleId?: number) => AppleSdkSurface["verifier"];
      Environment: {PRODUCTION: unknown; SANDBOX: unknown};
    };
    const environment = environmentName === "Production" ? library.Environment.PRODUCTION : library.Environment.SANDBOX;
    return {
      client: new library.AppStoreServerAPIClient(rawKey, keyId, issuerId, APPLE_BUNDLE_ID, environment),
      verifier: new library.SignedDataVerifier(appleTrustRoots(), true, environment, APPLE_BUNDLE_ID, APPLE_APP_ID),
      environment: environmentName,
    };
  } catch {
    return null;
  }
}

async function buildAppleClient(env: NodeJS.ProcessEnv): Promise<AppleEvidenceClient | null> {
  const sdk = await buildAppleSdk(env);
  if (!sdk) return null;
  return {
    environment: sdk.environment,
    async subscriptionStatus(originalTransactionId, ownerId) {
      try {
        const response = (await deadline(sdk.client.getAllSubscriptionStatuses(originalTransactionId))) as {
          environment?: unknown; bundleId?: unknown; appAppleId?: unknown;
          data?: Array<{lastTransactions?: Array<{originalTransactionId?: unknown; status?: unknown; signedTransactionInfo?: string; signedRenewalInfo?: string}>}>;
        };
        if (response.environment !== sdk.environment || response.bundleId !== APPLE_BUNDLE_ID
          || (sdk.environment === "Production" && response.appAppleId !== APPLE_APP_ID)) return null;
        const groups = response.data ?? [];
        if (groups.length > 20 || groups.some((group) => (group.lastTransactions?.length ?? 0) > 100)) return null;
        const matches = groups.flatMap((group) => group.lastTransactions ?? []).filter((item) => item.originalTransactionId === originalTransactionId);
        if (matches.length !== 1 || !matches[0].signedTransactionInfo || !matches[0].signedRenewalInfo
          || ![1, 2, 3, 4, 5].includes(matches[0].status as number)) return null;
        const item = matches[0];
        const [transaction, renewal] = await Promise.all([
          deadline(sdk.verifier.verifyAndDecodeTransaction(item.signedTransactionInfo!)),
          deadline(sdk.verifier.verifyAndDecodeRenewalInfo(item.signedRenewalInfo!)),
        ]);
        if (transaction.bundleId !== APPLE_BUNDLE_ID || transaction.environment !== sdk.environment
          || transaction.originalTransactionId !== originalTransactionId
          || typeof transaction.appAccountToken !== "string"
          || transaction.appAccountToken.toLowerCase() !== ownerId.toLowerCase()) return null;
        if (renewal.originalTransactionId !== originalTransactionId || renewal.environment !== sdk.environment
          || ![0, 1].includes(renewal.autoRenewStatus as number)) return null;
        return {status: item.status as number};
      } catch {
        return null;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Google Play Developer API client (androidpublisher). Mirrors
// lib/server/play/production-verification.ts — the same RS256 JWT bearer
// exchange, the same subscriptionsv2 read, the same strict response
// handling — and the token-vault open from lib/server/play/token-vault.ts,
// re-implemented here because both modules are Next server-only and the
// deletion worker runs in plain Node. Fail-closed throughout: any missing
// or malformed credential, any unsealable envelope, any unverifiable
// response resolves to null, which the gatherer records as unreconciled.
// The client exists so the Play stream reconciles the day a Play
// developer account and service account exist; until the env contract in
// the header is provisioned it is simply never built.
// ---------------------------------------------------------------------------

const PLAY_TOKEN_URL = "https://oauth2.googleapis.com/token";
const PLAY_API_ORIGIN = "https://androidpublisher.googleapis.com";
const PLAY_SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const PLAY_MAX_BODY = 256 * 1024;

const playRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

async function playReadJson(url: string, init: RequestInit): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {...init, signal: controller.signal, redirect: "error", cache: "no-store"});
    if (!response.ok || response.redirected || !response.body || Number(response.headers.get("content-length")) > PLAY_MAX_BODY)
      throw new Error("Google Play evidence unavailable.");
    const reader = response.body.getReader();
    let size = 0;
    const chunks: Uint8Array[] = [];
    try {
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        size += value.length;
        if (size > PLAY_MAX_BODY) { await reader.cancel(); throw new Error("Google Play evidence unavailable."); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes)) as unknown;
  } finally { clearTimeout(timer); }
}

// Mirror of the token-vault open (lib/server/play/token-vault.ts): the
// envelope is AES-256-GCM under the vault encryption key, AAD-bound to
// package, scope, owner and fingerprint, and the opened token must
// reproduce the keyed fingerprint under the index key. Any deviation
// returns null — the claim is unverifiable, never guessed. The raw token
// exists only inside the production client that opened it.
function openPlayToken(
  claim: PlayPurchaseClaim, ownerId: string, scope: string,
  encryptionKey: Buffer, indexKey: Buffer,
): string | null {
  try {
    if (claim.credentialVersion !== 1 || !/^[0-9a-f]{64}$/.test(claim.fingerprint) || claim.credentialEnvelope.length > 5600) return null;
    const parts = claim.credentialEnvelope.split(".");
    if (parts.length !== 4 || parts[0] !== "v1") return null;
    const decode = (value: string): Buffer | null => {
      if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
      const data = Buffer.from(value, "base64url");
      return data.toString("base64url") === value ? data : null;
    };
    const iv = decode(parts[1]), tag = decode(parts[2]), data = decode(parts[3]);
    if (!iv || !tag || !data || iv.length !== 12 || tag.length !== 16 || data.length < 16 || data.length > 4096) return null;
    const aad = Buffer.from(JSON.stringify(["hoopcheck-play-v1", PLAY_PACKAGE, scope, ownerId.toLowerCase(), claim.fingerprint]));
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey, iv);
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    const token = new TextDecoder("utf-8", {fatal: true}).decode(Buffer.concat([decipher.update(data), decipher.final()]));
    if (!/^[A-Za-z0-9._~-]{16,4096}$/.test(token)) return null;
    const fingerprint = createHmac("sha256", indexKey).update(JSON.stringify(["hoopcheck-play-index-v1", PLAY_PACKAGE, scope, token])).digest("hex");
    if (!timingSafeEqual(Buffer.from(fingerprint, "hex"), Buffer.from(claim.fingerprint, "hex"))) return null;
    return token;
  } catch {
    return null;
  }
}

async function buildPlayClient(env: NodeJS.ProcessEnv): Promise<PlayEvidenceClient | null> {
  // Deployment binding, exactly like the Stripe client: the worker's bound
  // project decides which Play environment is genuine here (production
  // project = production purchases, isolated project = license-test
  // purchases). Any other binding is not evidence.
  const ref = env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF;
  const environment = ref === "ucbdceaieyenljcwlhnj" ? "production" : ref === "oibsppyngtbfaitlxlvl" ? "test" : null;
  if (!environment) return null;
  const email = env.HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL;
  const pem = (env.HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY || "").trim().replace(/\\n/g, "\n");
  const encHex = env.HOOPCHECK_PLAY_TOKEN_ENCRYPTION_KEY || "", idxHex = env.HOOPCHECK_PLAY_TOKEN_INDEX_KEY || "";
  if (!email || email.length > 254 || !/^[a-z0-9._-]+@[a-z0-9.-]+\.iam\.gserviceaccount\.com$/i.test(email)) return null;
  if (!pem.startsWith("-----BEGIN PRIVATE KEY-----") || !pem.endsWith("-----END PRIVATE KEY-----")) return null;
  if (!/^[0-9a-f]{64}$/i.test(encHex) || !/^[0-9a-f]{64}$/i.test(idxHex)) return null;
  const encryptionKey = Buffer.from(encHex, "hex"), indexKey = Buffer.from(idxHex, "hex");
  if (timingSafeEqual(encryptionKey, indexKey)) return null;
  let privateKey: ReturnType<typeof createPrivateKey>;
  try {
    privateKey = createPrivateKey(pem);
    if (privateKey.asymmetricKeyType !== "rsa" || (privateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) return null;
  } catch { return null; }

  async function accessToken(): Promise<string | null> {
    try {
      const now = Math.floor(Date.now() / 1000);
      if (!Number.isSafeInteger(now) || now <= 0) return null;
      const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
      const input = b64({alg: "RS256", typ: "JWT"}) + "." + b64({iss: email, scope: PLAY_SCOPE, aud: PLAY_TOKEN_URL, iat: now, exp: now + 300});
      const assertion = input + "." + sign("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url");
      const result = await playReadJson(PLAY_TOKEN_URL, {
        method: "POST",
        headers: {"Content-Type": "application/x-www-form-urlencoded"},
        body: new URLSearchParams({grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion}).toString(),
      });
      if (!playRecord(result) || typeof result.access_token !== "string"
        || !/^[A-Za-z0-9._~+\/-]{1,8192}={0,2}$/.test(result.access_token)
        || typeof result.token_type !== "string" || result.token_type.toLowerCase() !== "bearer"
        || typeof result.expires_in !== "number" || !Number.isSafeInteger(result.expires_in) || result.expires_in <= 0) return null;
      return result.access_token;
    } catch { return null; }
  }

  async function apiGet(path: string): Promise<unknown> {
    const auth = await accessToken();
    if (!auth) return null;
    try {
      return await playReadJson(PLAY_API_ORIGIN + path, {method: "GET", headers: {Authorization: "Bearer " + auth, Accept: "application/json"}});
    } catch { return null; }
  }

  return {
    environment,
    async subscriptionState(claim, ownerId) {
      try {
        const token = openPlayToken(claim, ownerId, environment, encryptionKey, indexKey);
        if (!token) return null;
        const payload = await apiGet("/androidpublisher/v3/applications/" + PLAY_PACKAGE + "/purchases/subscriptionsv2/tokens/" + encodeURIComponent(token));
        if (!playRecord(payload) || payload.packageName !== PLAY_PACKAGE) return null;
        // Identity binding, mirroring the shared classifier
        // (lib/billing/play-subscription.ts): the payload's obfuscated
        // external account id must equal the claim's recorded account id,
        // and the license-test marker must match the bound environment
        // (present in test, absent in production).
        if (!playRecord(payload.externalAccountIdentifiers) || payload.externalAccountIdentifiers.obfuscatedExternalAccountId !== claim.accountId) return null;
        if (environment === "production" ? Object.hasOwn(payload, "testPurchase") : !playRecord(payload.testPurchase)) return null;
        if (typeof payload.subscriptionState !== "string" || !Array.isArray(payload.lineItems) || payload.lineItems.length < 1 || payload.lineItems.length > 50) return null;
        let expiryTime: string | null = null;
        for (const item of payload.lineItems) {
          if (!playRecord(item) || typeof item.expiryTime !== "string" || !Number.isFinite(Date.parse(item.expiryTime))) return null;
          if (expiryTime === null || Date.parse(item.expiryTime) > Date.parse(expiryTime)) expiryTime = item.expiryTime;
        }
        return {
          state: payload.subscriptionState,
          latestOrderId: typeof payload.latestOrderId === "string" && payload.latestOrderId.length > 0 ? payload.latestOrderId : null,
          expiryTime,
        };
      } catch { return null; }
    },
    async orderState(orderId) {
      try {
        if (!/^[A-Za-z0-9._~-]{1,256}$/.test(orderId)) return null;
        const payload = await apiGet("/androidpublisher/v3/applications/" + PLAY_PACKAGE + "/orders/" + encodeURIComponent(orderId));
        if (!playRecord(payload) || payload.orderId !== orderId || typeof payload.state !== "string") return null;
        return {state: payload.state};
      } catch { return null; }
    },
  };
}

const PLAY_TABLES: Array<[table: string, column: string]> = [
  ["play_memberships", "user_id"],
  ["play_purchase_claims", "owner_id"],
  ["play_purchase_intents", "owner_id"],
  ["play_purchase_replacements", "owner_id"],
  ["play_fulfillments", "owner_id"],
  ["play_token_supersessions", "owner_id"],
  ["play_account_regions", "owner_id"],
];

export function createSupabaseBillingLedgerReader(admin: SupabaseClient): BillingLedgerReader {
  return {
    async stripeLink(ownerId) {
      const [subscription, trials] = await Promise.all([
        admin.from("subscriptions").select("stripe_customer_id,stripe_subscription_id").eq("user_id", ownerId).limit(21),
        admin.from("stripe_trial_claims").select("checkout_session_id").eq("user_id", ownerId).limit(101),
      ]);
      if (subscription.error || trials.error || !Array.isArray(subscription.data) || !Array.isArray(trials.data)
        || subscription.data.length > 20 || trials.data.length > 100) return null;
      const row = subscription.data[0] as {stripe_customer_id?: unknown; stripe_subscription_id?: unknown} | undefined;
      return {
        customerId: typeof row?.stripe_customer_id === "string" ? row.stripe_customer_id : null,
        subscriptionIds: typeof row?.stripe_subscription_id === "string" ? [row.stripe_subscription_id] : [],
        checkoutSessionIds: trials.data
          .map((claim) => (claim as {checkout_session_id?: unknown}).checkout_session_id)
          .filter((value): value is string => typeof value === "string" && value.length > 0),
      };
    },
    async appleLinks(ownerId) {
      const result = await admin.from("apple_memberships")
        .select("original_transaction_id,environment").eq("user_id", ownerId).limit(101);
      if (result.error || !Array.isArray(result.data) || result.data.length > 100) return null;
      const links: Array<{originalTransactionId: string; environment: string}> = [];
      for (const row of result.data) {
        const value = row as {original_transaction_id?: unknown; environment?: unknown};
        if (typeof value.original_transaction_id !== "string" || typeof value.environment !== "string") return null;
        links.push({originalTransactionId: value.original_transaction_id, environment: value.environment});
      }
      return links;
    },
    async playRowCount(ownerId) {
      let total = 0;
      for (const [table, column] of PLAY_TABLES) {
        const result = await admin.from(table).select("*", {count: "exact", head: true}).eq(column, ownerId);
        if (result.error || typeof result.count !== "number") return null;
        total += result.count;
      }
      return total;
    },
    async playLinks(ownerId) {
      const result = await admin.from("play_purchase_claims")
        .select("fingerprint,credential_envelope,credential_version,environment,account_id").eq("owner_id", ownerId).limit(101);
      if (result.error || !Array.isArray(result.data) || result.data.length > 100) return null;
      const links: PlayPurchaseClaim[] = [];
      for (const row of result.data) {
        const value = row as {fingerprint?: unknown; credential_envelope?: unknown; credential_version?: unknown; environment?: unknown; account_id?: unknown};
        if (typeof value.fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(value.fingerprint)
          || typeof value.credential_envelope !== "string" || value.credential_envelope.length === 0
          || value.credential_version !== 1
          || typeof value.environment !== "string"
          || typeof value.account_id !== "string" || !/^[0-9a-f]{64}$/.test(value.account_id)) return null;
        links.push({fingerprint: value.fingerprint, credentialEnvelope: value.credential_envelope, credentialVersion: 1, environment: value.environment, accountId: value.account_id});
      }
      return links;
    },
  };
}

// The production gather used by preserveBilling: deps are rebuilt from the
// runtime env on every call (no credential or client is ever cached across
// invocations), and the result is the bare p_reconciliation payload — null
// when no stream could be evidenced, exactly the pre-wiring behavior.
export async function gatherBillingReconciliation(
  admin: SupabaseClient, ownerId: string, totals: StreamTotals,
): Promise<ReconciliationEvidence | null> {
  const deps: BillingEvidenceDeps = {
    stripeClient: await buildStripeClient(process.env).catch(() => null),
    appleClient: await buildAppleClient(process.env).catch(() => null),
    playClient: await buildPlayClient(process.env).catch(() => null),
    ledger: createSupabaseBillingLedgerReader(admin),
  };
  const {reconciliation} = await createBillingEvidenceGatherer(deps)(ownerId, totals);
  return Object.keys(reconciliation).length > 0 ? reconciliation : null;
}
