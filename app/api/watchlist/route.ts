// Dedicated Watchlist API on top of the existing public.user_watchlists table.
// Reads and writes are pinned to the signed-in user (RLS own-only policies),
// exactly as components/WatchButton.tsx does from the client. No service
// role key is used here, and no new table or column is created.
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  isWatchlistAlertKey,
  isWatchlistTargetType,
  parseOwnedWatchlistListRow,
  watchlistPreferencePatch,
  confirmedOwnedWatchlistMutation,
  watchlistBaseAlerts,
  watchlistAdvancedAlerts,
  type WatchlistSchema,
  watchlistTargetTable,
} from "../../../lib/watchlist-list";

export const dynamic = "force-dynamic";
const uuid=(value:unknown):value is string=>typeof value==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const headers={"Cache-Control":"private, no-store"};
const BASE_FIELDS="id,user_id,target_type,target_id,notify,follow,created_at,alert_reviews,alert_ratings,alert_updates";
const selections={base:BASE_FIELDS,trust:BASE_FIELDS+",alert_trust_score",advanced:BASE_FIELDS+",muted,alert_trust_score,alert_roster_spots,alert_pay_warning"};
const advancedEnabled=()=>process.env.NEXT_PUBLIC_HOOPCHECK_ADVANCED_WATCHLIST_ENABLED==="true";
// Only an undefined-column response warrants falling back. Never mask an
// authorization failure or replay a write after an uncertain receipt.
async function readCompatible<T extends {error:{code?:string}|null}>(read:(fields:string)=>PromiseLike<T>){
  for(const schema of ["advanced","trust","base"] as const){
    const result=await read(selections[schema]);
    if(result.error?.code!=="42703"||schema==="base")return {schema,result,fields:selections[schema]};
  }
  throw Error("Watchlist unavailable");
}
function validRows(rows:unknown,owner:string,schema:WatchlistSchema){
  if(!Array.isArray(rows)||rows.length>1000)return null;
  const parsed=rows.map(row=>parseOwnedWatchlistListRow(row,owner,schema,advancedEnabled()));
  if(parsed.some(row=>row===null))return null;
  const entries=parsed.filter((row):row is NonNullable<typeof row>=>row!==null);
  if(new Set(entries.map(row=>row.id)).size!==entries.length||new Set(entries.map(row=>row.targetType+":"+row.targetId)).size!==entries.length)return null;
  return entries;
}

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
  if((targetType!==null||targetId!==null)&&(!isWatchlistTargetType(targetType)||!uuid(targetId)))return fail(400,"Invalid target.");
  const {schema,result:rows}=await readCompatible(fields=>{
    let query=auth.client.from("user_watchlists").select(fields).eq("user_id", auth.userId);
    if(targetType!==null&&targetId!==null)query=query.eq("target_type",targetType).eq("target_id",targetId);
    return query.order("created_at", { ascending: false }).order("id").limit(1001);
  });
  if(rows.error)return fail(503,"Watchlist is unavailable.");
  const entries=validRows(rows.data,auth.userId,schema);
  if(!entries||(targetType!==null&&entries.some(row=>row.targetType!==targetType||row.targetId!==targetId)))return fail(503,"Watchlist is unavailable.");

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
  const {schema,result:existing,fields}=await readCompatible(selection=>auth.client.from("user_watchlists").select(selection)
    .eq("user_id", auth.userId).eq("target_type",targetType).eq("target_id",targetId).maybeSingle());
  if(existing.error)return fail(503,"Watchlist is unavailable.");
  const existingEntry=parseOwnedWatchlistListRow(existing.data,auth.userId,schema,advancedEnabled());
  if(existing.data&&(!existingEntry||existingEntry.targetType!==targetType||existingEntry.targetId!==targetId))return fail(503,"Watchlist is unavailable.");
  const saved=existingEntry
    ?await auth.client.from("user_watchlists").update({follow:true}).eq("id",existingEntry.id)
      .eq("user_id", auth.userId).eq("target_type",targetType).eq("target_id",targetId).select(fields).maybeSingle()
    :await auth.client.from("user_watchlists").insert({user_id:auth.userId,target_type:targetType,target_id:targetId,
      follow:true,notify:false,alert_reviews:false,alert_ratings:false,alert_updates:false}).select(fields).maybeSingle();
  if(saved.error||!saved.data)return fail(503,"Follow not confirmed. Refresh before retrying.");
  const entry=parseOwnedWatchlistListRow(saved.data,auth.userId,schema,advancedEnabled());
  if(existing.data&&!confirmedOwnedWatchlistMutation(existing.data as unknown as Record<string,unknown>,saved.data,{follow:true},schema))return fail(409,"Follow not confirmed.");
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
  if (!uuid(row.id)||!row.patch||typeof row.patch!=="object"||Array.isArray(row.patch))return fail(400,"Invalid request.");
  const entries=Object.entries(row.patch);
  if(entries.length!==1)return fail(400,"Invalid preference.");
  const [key,value]=entries[0];
  if(typeof value!=="boolean"||!(key==="notify"||key==="follow"||key==="muted"||isWatchlistAlertKey(key)))return fail(400,"Invalid preference.");
  const {schema,result:current,fields}=await readCompatible(selection=>auth.client.from("user_watchlists").select(selection)
    .eq("id",row.id).eq("user_id",auth.userId).maybeSingle());
  if(current.error)return fail(503,"Watchlist is unavailable.");
  if(!current.data)return fail(404,"Watchlist entry not found.");
  const previous=current.data as unknown as Record<string,unknown>;
  const existing=parseOwnedWatchlistListRow(previous,auth.userId,schema,advancedEnabled());
  if(!existing||existing.id!==row.id)return fail(503,"Watchlist is unavailable.");
  const patch=watchlistPreferencePatch(previous,key,value,existing.supportedAlerts,schema==="advanced"&&existing.targetType==="team"&&advancedEnabled());
  if(!patch)return fail(409,"Preference unavailable.");
  // Compare-and-set the full observed preference state, as the website does.
  let query=auth.client.from("user_watchlists").update(patch).eq("id",row.id).eq("user_id",auth.userId)
    .eq("target_type",existing.targetType).eq("target_id",existing.targetId);
  for(const field of ["notify","follow",...watchlistBaseAlerts,...(schema!=="base"?["alert_trust_score"]:[]),...(schema==="advanced"?["muted",...watchlistAdvancedAlerts]:[])])query=query.eq(field,previous[field]);
  const updated=await query.select(fields).maybeSingle();
  if(updated.error||!confirmedOwnedWatchlistMutation(previous,updated.data,patch,schema))return fail(409,"Change not confirmed. Reload before retrying.");
  const parsed=parseOwnedWatchlistListRow(updated.data,auth.userId,schema,advancedEnabled());
  if(!parsed)return fail(503,"Watchlist is unavailable.");
  return NextResponse.json({entry:parsed},{headers});
}

export async function DELETE(request: Request) {
  if (serviceNotConfigured()) return fail(503, "Watchlist service is not configured.");
  const auth = await userClient(request);
  if (!auth) return fail(401, "Sign in required.");
  const id = new URL(request.url).searchParams.get("id");
  if (!uuid(id)) return fail(400, "Invalid request.");
  const removed = await auth.client
    .from("user_watchlists")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.userId)
    .select("id");
  if (removed.error) return fail(503, "Watchlist is unavailable.");
  if (!removed.data || removed.data.length === 0) return fail(404, "Watchlist entry not found.");
  if(removed.data.length!==1||removed.data[0]?.id!==id)return fail(409,"Removal not confirmed.");
  return NextResponse.json({ deleted: true },{headers});
}
