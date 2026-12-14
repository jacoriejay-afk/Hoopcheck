import { createPlayPurchaseCoordinator } from "./playPurchaseCoordinator";
import type { createPlayRecoveryJournal } from "./playRecoveryJournal";
type CoordinatorPorts = Parameters<typeof createPlayPurchaseCoordinator>[0];
type Quote = Parameters<CoordinatorPorts["prepare"]>[0];
type Intent = Parameters<CoordinatorPorts["launch"]>[0];
type Replacement = Parameters<CoordinatorPorts["launch"]>[1];
type Transport = (action: "identity" | "issue" | "consume" | "sync" | "replacement", token: string, body?: Record<string, unknown>) => Promise<unknown>;
/** Production bridge: the same reviewed purchase coordinator as the sandbox
 * bridge, scoped to environment "production". The coordinator now requires
 * production-scoped server replies (environment "production", outcome
 * "production_launch_authorized" / "production_fulfillment_confirmed"), so
 * sandbox evidence can never authorize or confirm a production purchase.
 * This bridge has no defaults: the caller must supply the production
 * transport, the native module ports and the production recovery journal,
 * and both the app flag and the native acceptance gate must independently
 * pass before any purchase flow can start. */
export function createPlayProductionBridge(p: {
  enabled(): boolean; available(): boolean; session: CoordinatorPorts["session"];
  request: Transport; native: { launch(intent: Intent, replacement?: Replacement): Promise<unknown>; restore(accountId: string): Promise<unknown> };
  journal: ReturnType<typeof createPlayRecoveryJournal>; now(): number;
  /** Optional H1 fallback supply (BillingClient storefront country).
   * Consulted only during prepare; the value reaches the issue request
   * solely as the `storefrontCountry` hint and only when it is a
   * well-formed ISO 3166-1 alpha-2 code. It is never persisted, never
   * part of the quote, and never sent on any other action. */
  storefrontCountry?: () => Promise<unknown>;
}) {
  const quote = (v: Quote) => ({ productId: v.productId, basePlanId: v.basePlanId, priceMicros: v.priceMicros, currency: v.currency });
  return createPlayPurchaseCoordinator({
    environment: "production",
    enabled: p.enabled, available: p.available, session: p.session, journal: p.journal, now: p.now,
    prepare: async (q, t) => {
      const body: Record<string, unknown> = quote(q);
      if (p.storefrontCountry) {
        let hint: unknown = null;
        try { hint = await p.storefrontCountry(); } catch { hint = null; }
        if (typeof hint === "string" && /^[A-Z]{2}$/.test(hint)) body.storefrontCountry = hint;
      }
      return p.request("issue", t, body);
    },
    consume: (i, t) => p.request("consume", t, { ...quote(i), intentId: i.intentId, expiresAt: i.expiresAt }),
    accountIdentity: (t) => p.request("identity", t),
    reviewReplacement: (i, oldToken, t) => p.request("replacement", t, { intentId: i.intentId, oldToken }),
    launch: (i, replacement) => p.native.launch(i, replacement), restore: (a) => p.native.restore(a),
    sync: (intentId, productId, purchaseToken, t) => p.request("sync", t, { intentId, productId, purchaseToken }),
  });
}
