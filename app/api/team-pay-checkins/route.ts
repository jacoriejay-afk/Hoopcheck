import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getHoopCheckEntitlements } from "../../../lib/membership-tier";
import { native2MediaSessionAllowed } from "../../../lib/native2/media-session";
import { readJsonBody, RequestBodyError } from "../../../lib/server/read-json-body";

export const dynamic = "force-dynamic";
const statuses = ["on_time", "late", "missing"] as const;
type PayStatus = typeof statuses[number];

function clients(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) throw new Error("Pay check-in service is not configured.");
  return {
    auth: createClient(url, anon, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }, global: { headers: { Authorization: "Bearer " + token } } }),
    db: createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } }),
  };
}
function lastTwelveMonths() {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + i, 1));
    return d.toISOString().slice(0, 10);
  });
}
function authorized(request: Request) {
  return /^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
}
export async function GET(request: Request) {
  const url = new URL(request.url);
  const teamIds = url.searchParams.getAll("teamId");
  const teamId = teamIds.length === 1 ? teamIds[0].toLowerCase() : "";
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(teamId)) return NextResponse.json({ error: "Provide a valid team." }, { status: 400 });
  try {
    const token = authorized(request);
    if (!token) return NextResponse.json({ error: "Sign in to view team pay history." }, { status: 401 });
    const { auth, db } = clients(token);
    const { data: authData, error: authError } = await auth.auth.getUser(token);
    if (authError || !authData.user) return NextResponse.json({ error: "Sign in to view team pay history." }, { status: 401 });
    if (!await native2MediaSessionAllowed(auth, token, authData.user)) return NextResponse.json({error:"Account session unavailable."},{status:403});
    const [{ data: viewer, error: viewerError }, { data: viewerSubscription, error: subscriptionError }] = await Promise.all([
      db.from("profiles").select("account_type").eq("id", authData.user.id).maybeSingle(),
      db.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id", authData.user.id).maybeSingle(),
    ]);
    if (viewerError || subscriptionError) throw Error("Pay history unavailable");
    const entitlements = getHoopCheckEntitlements({ accountType: viewer?.account_type, subscription: viewerSubscription });
    if (!entitlements.canViewTeamPayHistory) {
      return NextResponse.json({ error: "Team pay history is not available for this account." }, { status: 403 });
    }
    const months = lastTwelveMonths();
    // PostgREST caps returned rows. Never interpret a truncated first page
    // as complete evidence or publish a partial aggregate after a failed page.
    const pageSize = 500, maxRows = 10000;
    const grouped = new Map(months.map(month => [month, { total: 0, on_time: 0, late: 0, missing: 0 }]));
    let expected: number | null = null, received = 0, lastId = "";
    for (let offset = 0; offset < maxRows; offset += pageSize) {
      const { data, error, count } = await db.from("team_pay_checkins")
        .select("id,team_id,pay_month,pay_status", { count: "exact" })
        .eq("team_id", teamId).gte("pay_month", months[0]).lte("pay_month", months[11])
        .order("id", { ascending: true }).range(offset, offset + pageSize - 1);
      if (error || !Array.isArray(data) || typeof count !== "number" || !Number.isSafeInteger(count) ||
          count < 0 || count > maxRows || (expected !== null && expected !== count) ||
          data.length !== Math.min(pageSize, Math.max(0, count - offset))) throw Error("Incomplete pay history");
      expected = count;
      for (const row of data) {
        const bucket = grouped.get(row.pay_month);
        if (!bucket || row.team_id !== teamId || typeof row.id !== "string" ||
            !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(row.id) || row.id <= lastId ||
            !statuses.includes(row.pay_status as PayStatus)) throw Error("Invalid pay history");
        lastId = row.id;
        bucket.total++;
        bucket[row.pay_status as PayStatus]++;
        received++;
      }
      if (received === expected) break;
    }
    if (expected === null || received !== expected) throw Error("Incomplete pay history");
    if (!await native2MediaSessionAllowed(auth, token, authData.user)) return NextResponse.json({error:"Account session unavailable."},{status:403});
    // Only aggregate buckets meeting the anonymity threshold leave the server.
    return NextResponse.json({ months: [...grouped.entries()].filter(([, counts]) => counts.total >= 3).map(([month, counts]) => ({ month, ...counts })) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Pay timeline aggregate failed");
    return NextResponse.json({ error: "Pay timeline is temporarily unavailable." }, { status: 503 });
  }
}
export async function POST(request: Request) {
  const token = authorized(request);
  if (!token) return NextResponse.json({ error: "Sign in to submit a pay check-in." }, { status: 401 });
  let body: { teamId?: unknown; month?: unknown; status?: unknown };
  try {
    const parsed=await readJsonBody(request,1024);
    if(!parsed||typeof parsed!=="object"||Array.isArray(parsed)||Object.keys(parsed).length!==3)throw new RequestBodyError(400);
    body=parsed;
  } catch(error) { return NextResponse.json({ error: "Invalid request." }, { status: error instanceof RequestBodyError ? error.status : 400 }); }
  const teamId = typeof body.teamId === "string" ? body.teamId : "";
  const month = typeof body.month === "string" ? body.month : "";
  const status = body.status as PayStatus;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(teamId) || !/^\d{4}-\d{2}-01$/.test(month) || !statuses.includes(status)) {
    return NextResponse.json({ error: "Choose a team, month, and valid pay status." }, { status: 400 });
  }
  const months = lastTwelveMonths();
  if (!months.includes(month)) return NextResponse.json({ error: "Check-ins are available for the last 12 months only." }, { status: 400 });
  try {
    const { auth, db } = clients(token);
    const { data: authData, error: authError } = await auth.auth.getUser(token);
    const user = authData.user;
    if (authError || !user || !user.email_confirmed_at) return NextResponse.json({ error: "A confirmed player account is required." }, { status: 401 });
    if (!await native2MediaSessionAllowed(auth, token, user)) return NextResponse.json({error:"Account session unavailable."},{status:403});
    const [{ data: profile, error: profileError }, { data: subscription, error: subscriptionError }] = await Promise.all([
      db.from("profiles").select("account_type,player_verified").eq("id", user.id).maybeSingle(),
      db.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id", user.id).maybeSingle(),
    ]);
    if (profileError) return NextResponse.json({ error: "Unable to verify your player account." }, { status: 500 });
    const entitlements = getHoopCheckEntitlements({
      accountType: profile?.account_type,
      subscription,
      playerVerified: profile?.player_verified === true,
    });
    if (subscriptionError || !entitlements.canSubmitPayCheckIn) {
      return NextResponse.json({ error: "An active Pro or Premium membership is required to submit a pay check-in." }, { status: 403 });
    }
    const { data: eligible, error: eligibilityError } = await auth.rpc("can_user_review_team", { p_user_id: user.id, p_team_id: teamId });
    if (eligibilityError || eligible !== true) return NextResponse.json({ error: "Only players who played for this team can submit a check-in." }, { status: 403 });
    // The eligibility RPC binds p_user_id to auth.uid(). A service JWT has
    // no player uid. Keep the raw table service-only; use the verified caller
    // for the proof and recheck the active session immediately before writing.
    if (!await native2MediaSessionAllowed(auth, token, user)) return NextResponse.json({error:"Account session unavailable."},{status:403});
    const { error } = await db.from("team_pay_checkins").insert({ team_id: teamId, player_id: user.id, pay_month: month, pay_status: status });
    if (error?.code === "23505") return NextResponse.json({ error: "You already submitted a check-in for this team and month." }, { status: 409 });
    if (error) throw error;
    return NextResponse.json({ success: true }, { status: 201 });
  } catch {
    console.error("Pay check-in submission failed");
    return NextResponse.json({ error: "Unable to submit your check-in right now." }, { status: 503 });
  }
}
