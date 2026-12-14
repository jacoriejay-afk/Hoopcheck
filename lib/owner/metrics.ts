import { ambassadorDb } from "../ambassador/server";

async function getReferralClickTotal(db: ReturnType<typeof ambassadorDb> | null) {
  const label = "Ambassador referral clicks";
  if (!db) return { label, value: "Unavailable" };

  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const pageSize = 100;
  const maxPages = 100;
  let afterId: string | undefined;
  let total = BigInt(0);
  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    const page = db.from("ambassador_clicks").select("ambassador_id, clicks")
      .order("ambassador_id").limit(pageSize);
    const { data, error } = await (afterId ? page.gt("ambassador_id", afterId) : page);
    if (error || !Array.isArray(data) || data.length > pageSize) return { label, value: "Unavailable" };
    // PostgreSQL UUID order matches canonical lowercase hexadecimal order.
    // Reject duplicate or regressing keys even within the terminal page.
    for (const row of data) {
      if (!row || typeof row.ambassador_id !== "string" || !uuid.test(row.ambassador_id) || !Number.isSafeInteger(row.clicks) || row.clicks < 0) return { label, value: "Unavailable" };
      const key = row.ambassador_id.toLowerCase();
      if (afterId !== undefined && key <= afterId) return { label, value: "Unavailable" };
      afterId = key;
      total += BigInt(row.clicks);
    }
    if (data.length < pageSize) return { label, value: String(total) };
  }
  return { label, value: "Unavailable" }; // bounded report, never a partial total
}

export async function getOwnerMetrics() {
  const db = process.env.SUPABASE_SERVICE_ROLE_KEY ? ambassadorDb() : null;
  const since = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
  const options = { count: "exact", head: true } as const;

  async function metric(
    label: string,
    query?: PromiseLike<{ count: number | null; error: unknown }>,
  ) {
    try {
      const result = await query;
      const value = !result || result.error || result.count == null || !Number.isSafeInteger(result.count) || result.count < 0 ? "Unavailable" : String(result.count);
      return { label, value };
    } catch { return { label, value: "Unavailable" }; }
  }

  return Promise.all([
    metric("Registered profiles", db?.from("profiles").select("*", options)),
    metric("Profiles created in the last 30 days", db?.from("profiles").select("*", options)
      .gte("created_at", since)),
    metric("Active/trialing Stripe/manual subscription records", db?.from("subscriptions").select("*", options)
      .in("status", ["active", "trialing"])),
    metric("Active/trialing Apple membership sources", db?.from("membership_sources").select("*", options)
      .eq("provider", "apple").in("status", ["active", "trialing"])),
    metric("Accounts with active paid access", db?.from("membership_entitlements").select("*", options)
      .in("plan", ["pro", "premium"]).in("status", ["active", "trialing"]).or(`current_period_end.is.null,current_period_end.gt.${new Date().toISOString()}`)),
    getReferralClickTotal(db).catch(() => ({label:"Ambassador referral clicks",value:"Unavailable"})),
    metric("Attributed signups", db?.from("ambassador_attributions").select("*", options)),
    metric("Qualified paying referrals", db?.from("ambassador_attributions").select("*", options)
      .not("first_paid_at", "is", null).is("disqualified_at", null)),
    metric("Pending commission records", db?.from("ambassador_commissions").select("*", options)
      .eq("status", "pending")),
    metric("Approved payouts awaiting payment", db?.from("ambassador_payouts").select("*", options)
      .eq("status", "approved")),
  ]);
}

