export type EffectiveMembership = {
  plan: "pro" | "premium" | null;
  status: string;
  access_status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  billing_interval: "month" | "6_month" | "year";
  provider: "apple" | "stripe" | "manual" | "google_play";
};

export function parseEffectiveMembership(value: unknown): EffectiveMembership | null {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Membership could not be verified.");
  const row = value as Record<string, unknown>;
  if (![null, "pro", "premium"].includes(row.plan as null | string) || typeof row.status !== "string" ||
    typeof row.access_status !== "string" || !(row.current_period_end === null || typeof row.current_period_end === "string" && Number.isFinite(Date.parse(row.current_period_end))) ||
    typeof row.cancel_at_period_end !== "boolean" || !["month", "6_month", "year"].includes(String(row.billing_interval)) || !["apple", "stripe", "manual", "google_play"].includes(String(row.provider))) throw Error("Membership could not be verified.");
  return row as EffectiveMembership;
}

// Display-only readback from a verified first-party Play membership receipt.
// Access control remains with the canonical account entitlement response.
export function playReceiptTier(membership:EffectiveMembership, now=Date.now()):"free"|"pro"|"premium"{
  if(membership.provider!=="google_play"||(membership.plan!=="pro"&&membership.plan!=="premium")||
     (membership.status!=="active"&&membership.status!=="trialing")||!membership.current_period_end)return "free";
  const expires=Date.parse(membership.current_period_end);
  return Number.isFinite(now)&&Number.isFinite(expires)&&expires>now?membership.plan:"free";
}
