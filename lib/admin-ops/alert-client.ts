import type { SupabaseClient } from "@supabase/supabase-js";
import { parseAdminAlertFilter, matchesAdminAlertPreference, type AdminAlertFilter } from "./alert-preferences.ts";
import { ACTIVE_TICKET_STATUSES, PRIORITY_TICKET_LEVELS, priorityAlerts, type PriorityAlert } from "./priority-alerts.ts";
import { assuranceForVerifiedUser } from "../auth/mfa-core.ts";

async function staffSession(client:SupabaseClient, uid:string, signal:AbortSignal) {
  const first = await client.auth.getSession();
  if (signal.aborted || first.error || first.data.session?.user.id !== uid) throw Error("Staff session changed");
  const token = first.data.session.access_token, header = "Bearer " + token;
  const actual = await client.auth.getUser(token);
  const active=await client.rpc("confirm_active_account_session").setHeader("Authorization",header).abortSignal(signal);
  const role = await client.rpc("is_current_user_admin_or_moderator").setHeader("Authorization",header).abortSignal(signal);
  const last = await client.auth.getSession();
  if (signal.aborted || active.error || active.data!==true || actual.error || actual.data.user?.id !== uid || !actual.data.user.email_confirmed_at || assuranceForVerifiedUser(token,actual.data.user).required || role.error || role.data !== true || last.error || last.data.session?.user.id !== uid || last.data.session.access_token !== token) throw Error("Staff access required");
  return header;
}
export async function loadAdminAlertPreference(client:SupabaseClient,uid:string,signal:AbortSignal) {
  const header = await staffSession(client,uid,signal);
  const result = await client.from("hc_admin_alert_preferences").select("inbox_filter").eq("user_id",uid).setHeader("Authorization",header).abortSignal(signal).maybeSingle();
  if (await staffSession(client,uid,signal) !== header) throw Error("Staff session changed");
  if (result.error) throw Error("Preference unavailable");
  const value = result.data ? parseAdminAlertFilter(result.data.inbox_filter) : "all";
  if (!value) throw Error("Invalid preference");
  return value;
}
export async function saveAdminAlertPreference(client:SupabaseClient,uid:string,value:AdminAlertFilter,signal:AbortSignal) {
  if (!parseAdminAlertFilter(value)) throw Error("Invalid preference");
  const header = await staffSession(client,uid,signal);
  // Update only the mutable column. First-save insert handles the no-row case.
  const update = await client.from("hc_admin_alert_preferences").update({inbox_filter:value}).eq("user_id",uid).setHeader("Authorization",header).abortSignal(signal).select("inbox_filter").maybeSingle();
  if (update.error) throw Error("Preference update unconfirmed");
  if (!update.data) {
    if (await staffSession(client,uid,signal) !== header) throw Error("Staff session changed");
    const insert = await client.from("hc_admin_alert_preferences").insert({user_id:uid,inbox_filter:value}).setHeader("Authorization",header).abortSignal(signal).select("inbox_filter").single();
    if (insert.error || insert.data?.inbox_filter !== value) throw Error("Preference insert unconfirmed");
  } else if (update.data.inbox_filter !== value) throw Error("Preference update unconfirmed");
  const confirmed = await loadAdminAlertPreference(client,uid,signal);
  if (await staffSession(client,uid,signal)!==header || confirmed !== value) throw Error("Preference changed on another device");
  return confirmed;
}
export async function countPreferredAdminAlerts(client:SupabaseClient,uid:string,value:AdminAlertFilter,signal:AbortSignal) {
  if (!parseAdminAlertFilter(value)) throw Error("Invalid preference");
  const header=await staffSession(client,uid,signal);
  const base=()=>client.from("support_tickets").select("id",{head:true,count:"exact"}).in("status",["open","in_progress","waiting_on_user"]).setHeader("Authorization",header).abortSignal(signal);
  const urgent=base().eq("priority","urgent");
  let high=base().eq("priority","high");
  if(value==="security"||value==="billing") high=high.eq("category",value);
  const [a,b]=await Promise.all([urgent,value==="urgent"?Promise.resolve(null):high]);
  if (await staffSession(client,uid,signal) !== header) throw Error("Staff session changed");
  if(a.error||a.count===null||(b&&(b.error||b.count===null)))throw Error("Priority count unavailable");
  return a.count+(b?.count??0);
}

/** Bounded metadata-only preview. All urgent items precede high-priority items;
 * no ticket content or requester identity is included in this workspace. */
export async function readPreferredAdminAlerts(client:SupabaseClient,uid:string,value:AdminAlertFilter,signal:AbortSignal):Promise<PriorityAlert[]>{
 if(!parseAdminAlertFilter(value))throw Error("Invalid preference");
 const header=await staffSession(client,uid,signal);
 const base=()=>client.from("support_tickets").select("id,category,priority,status,created_at").in("status",ACTIVE_TICKET_STATUSES).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(20).setHeader("Authorization",header).abortSignal(signal);
 const urgent=base().eq("priority","urgent");
 let high=base().eq("priority","high");
 if(value==="security"||value==="billing")high=high.eq("category",value);
 const [a,b]=await Promise.all([urgent,value==="urgent"?Promise.resolve(null):high]);
 if(await staffSession(client,uid,signal)!==header||a.error||!Array.isArray(a.data)||a.data.length>20||(b&&(b.error||!Array.isArray(b.data)||b.data.length>20)))throw Error("Priority queue unavailable");
 const rows=[...a.data,...(b?.data??[])];
 if(new Set(rows.map(row=>row.id)).size!==rows.length||rows.some(row=>!row||typeof row.id!=="string"||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.id)||typeof row.category!=="string"||row.category.length>64||!ACTIVE_TICKET_STATUSES.includes(row.status)||!PRIORITY_TICKET_LEVELS.includes(row.priority)||typeof row.created_at!=="string"||!Number.isFinite(Date.parse(row.created_at))||!matchesAdminAlertPreference(row,value)))throw Error("Invalid priority queue");
 return priorityAlerts(rows).slice(0,20);
}
