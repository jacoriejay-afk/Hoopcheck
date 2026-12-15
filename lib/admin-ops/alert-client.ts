import type { SupabaseClient } from "@supabase/supabase-js";
import { parseAdminAlertFilter, type AdminAlertFilter } from "./alert-preferences.ts";

async function staffSession(client:SupabaseClient, uid:string, signal:AbortSignal) {
  const first = await client.auth.getSession();
  if (signal.aborted || first.error || first.data.session?.user.id !== uid) throw Error("Staff session changed");
  const token = first.data.session.access_token, header = "Bearer " + token;
  const actual = await client.auth.getUser(token);
  const active=await client.rpc("confirm_active_account_session").setHeader("Authorization",header).abortSignal(signal);
  const role = await client.rpc("is_current_user_admin_or_moderator").setHeader("Authorization",header).abortSignal(signal);
  const last = await client.auth.getSession();
  if (signal.aborted || active.error || active.data!==true || actual.error || actual.data.user?.id !== uid || role.error || role.data !== true || last.error || last.data.session?.user.id !== uid || last.data.session.access_token !== token) throw Error("Staff access required");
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
