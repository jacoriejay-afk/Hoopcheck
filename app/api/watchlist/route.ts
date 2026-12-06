// Dedicated Watchlist API on top of the existing public.user_watchlists table.
// Reads and writes are pinned to the signed-in user (RLS own-only policies),
// exactly as components/WatchButton.tsx does from the client. No service
// role key is used here, and no new table or column is created.
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  isWatchlistAlertKey,
  isWatchlistTargetType,
  parseWatchlistListRow,
  watchlistTargetTable,
  type WatchlistListRow,
} from "../../../lib/watchlist-list";

export const dynamic = "force-dynamic";
const uuid=(value:unknown):value is string=>typeof value==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const headers={"Cache-Control":"private, no-store"};
const WATCHLIST_FIELDS =
  "id,user_id,target_type,target_id,notify,follow,created_at,alert_reviews,alert_ratings,alert_updates,muted,alert_trust_score,alert_roster_spots,alert_pay_warning";

function fail(status: number, message: string) {
  return NextResponse.json({ error: message }, { status, headers });
}

function serviceNotConfigured(): boolean {
  return !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
}

function bearerToken(request: Request): string | null {
  const match = /^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization") ?? "");
  return match ? match[1] : null;
}

// Verifies the Bearer token with the publishable key and returns a client
// that can only see the caller own rows (RLS). Returns null when the
// token is missing or does not belong to a user.
async function userClient(request: Request) {
  const token = bearerToken(request);
  if (!token) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string;
  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: "Bearer " + token } },
  });
  const user = await client.auth.getUser(token);
  if (user.error || !user.data.user) return null;
  return { client, userId: user.data.user.id };
}

export async function GET(request: Request) {
  if (serviceNotConfigured()) return fail(503, "Watchlist service is not configured.");
  const auth = await userClient(request);
  if (!auth) return fail(401, "Sign in required.");
  const params=new URL(request.url).searchParams;
  const targetType=params.get("targetType"), targetId=params.get("targetId");
  let query=auth.client.from("user_watchlists").select(WATCHLIST_FIELDS).eq("user_id", auth.userId);
  if(targetType!==null||targetId!==null){
    if(!isWatchlistTargetType(targetType)||!uuid(targetId))return fail(400,"Invalid target.");
    query=query.eq("target_type",targetType).eq("target_id",targetId);
  }
  const rows = await query.order("created_at", { ascending: false });
  if (rows.error) return fail(503, "Watchlist is unavailable.");
  const entries: WatchlistListRow[] = [];
  for (const row of rows.data ?? []) {
    const parsed = parseWatchlistListRow(row);
    if (parsed) entries.push(parsed);
  }

  // Resolve target names from the public directory tables. A missing
  // target (deleted team, coach or league) keeps a null name.
  const names = new Map<string, {name:string;side:"mens"|"womens"|null}>();
  for (const targetType of ["team", "coach", "league"] as const) {
    const ids = entries.filter((entry) => entry.targetType === targetType).map((entry) => entry.targetId);
    if (ids.length === 0) continue;
    const found = await auth.client.from(watchlistTargetTable(targetType)).select(targetType==="team"?"id,name,basketball_type":"id,name").in("id", ids);
    if (found.error) continue;
    for (const item of found.data ?? []) {
      const record = item as unknown as { id?: unknown; name?: unknown; basketball_type?: unknown };
      if (typeof record.id === "string" && typeof record.name === "string") {
        names.set(targetType + ":" + record.id, {name:record.name,side:record.basketball_type==="womens"?"womens":record.basketball_type==="mens"?"mens":null});
      }
    }
  }
  return NextResponse.json({
    entries: entries.map((entry) => ({
      ...entry,
      targetName: names.get(entry.targetType + ":" + entry.targetId)?.name ?? null,
      targetSide: names.get(entry.targetType + ":" + entry.targetId)?.side ?? null,
    })),
  },{headers});
}

// A native profile can follow an existing directory target without resetting its alerts.
export async function POST(request: Request) {
  if (serviceNotConfigured()) return fail(503, "Watchlist service is not configured.");
  const auth=await userClient(request);
  if(!auth)return fail(401,"Sign in required.");
  const body:unknown=await request.json().catch(()=>null);
  if(!body||typeof body!=="object"||Array.isArray(body))return fail(400,"Invalid request.");
  const {targetType,targetId}=body as Record<string,unknown>;
  if(!isWatchlistTargetType(targetType)||!uuid(targetId))return fail(400,"Invalid target.");
  let targetQuery=auth.client.from(watchlistTargetTable(targetType)).select(targetType==="team"?"id,name,basketball_type":"id,name").eq("id",targetId).eq("active",true);
  if(targetType==="league")targetQuery=targetQuery.eq("basketball_type","mens");
  const target=await targetQuery.maybeSingle();
  if(target.error)return fail(503,"Directory unavailable.");
  if(!target.data)return fail(404,"Directory target not found.");
  const directory=target.data as unknown as {id:string;name:string;basketball_type?:unknown};
  const side=directory.basketball_type==="womens"?"womens":directory.basketball_type==="mens"?"mens":null;
  if(targetType==="team"){
    if(!side)return fail(404,"Directory target not found.");
    if(side==="womens"){
      const mirror=await auth.client.from("womens_teams").select("id").eq("id",targetId).eq("active",true).maybeSingle();
      if(mirror.error)return fail(503,"Directory unavailable.");
      if(!mirror.data)return fail(404,"Directory target not found.");
    }
  }
  const existing=await auth.client.from("user_watchlists").select(WATCHLIST_FIELDS)
    .eq("user_id", auth.userId).eq("target_type",targetType).eq("target_id",targetId).maybeSingle();
  if(existing.error)return fail(503,"Watchlist is unavailable.");
  const saved=existing.data
    ?await auth.client.from("user_watchlists").update({follow:true}).eq("id",existing.data.id)
      .eq("user_id", auth.userId).eq("target_type",targetType).eq("target_id",targetId).select(WATCHLIST_FIELDS).maybeSingle()
    :await auth.client.from("user_watchlists").insert({user_id:auth.userId,target_type:targetType,target_id:targetId,
      follow:true,notify:false,alert_reviews:false,alert_ratings:false,alert_updates:false}).select(WATCHLIST_FIELDS).maybeSingle();
  if(saved.error||!saved.data)return fail(503,"Follow not confirmed. Refresh before retrying.");
  const entry=parseWatchlistListRow(saved.data);
  if(!entry||entry.targetType!==targetType||entry.targetId!==targetId||!entry.follow)return fail(503,"Follow not confirmed.");
  return NextResponse.json({entry:{...entry,targetName:directory.name,targetSide:side}},{headers});
}

export async function PATCH(request: Request) {
  if (serviceNotConfigured()) return fail(503, "Watchlist service is not configured.");
  const auth = await userClient(request);
  if (!auth) return fail(401, "Sign in required.");
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400, "Invalid request.");
  const row = body as Record<string, unknown>;
  if (typeof row.id !== "string" || row.id.length === 0) return fail(400, "Invalid request.");
  if (!row.patch || typeof row.patch !== "object" || Array.isArray(row.patch)) return fail(400, "Invalid request.");
  const patch = row.patch as Record<string, unknown>;
  const update: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === "notify" || key === "follow" || key === "muted" || isWatchlistAlertKey(key)) {
      if (typeof value !== "boolean") return fail(400, "Invalid request.");
      update[key] = value;
    } else {
      return fail(400, "Invalid request.");
    }
  }

  if (Object.keys(update).length === 0) return fail(400, "Invalid request.");
  const updated = await auth.client
    .from("user_watchlists")
    .update(update)
    .eq("id", row.id)
    .eq("user_id", auth.userId)
    .select(WATCHLIST_FIELDS)
    .maybeSingle();
  if (updated.error) return fail(503, "Watchlist is unavailable.");
  if (!updated.data) return fail(404, "Watchlist entry not found.");
  const parsed = parseWatchlistListRow(updated.data);
  if (!parsed) return fail(503, "Watchlist is unavailable.");
  return NextResponse.json({ entry: parsed },{headers});
}

export async function DELETE(request: Request) {
  if (serviceNotConfigured()) return fail(503, "Watchlist service is not configured.");
  const auth = await userClient(request);
  if (!auth) return fail(401, "Sign in required.");
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return fail(400, "Invalid request.");
  const removed = await auth.client
    .from("user_watchlists")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.userId)
    .select("id");
  if (removed.error) return fail(503, "Watchlist is unavailable.");
  if (!removed.data || removed.data.length === 0) return fail(404, "Watchlist entry not found.");
  return NextResponse.json({ deleted: true },{headers});
}
