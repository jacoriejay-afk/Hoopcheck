import {PRIVATE_GROUP_NOTICE,PRIVATE_GROUP_NOTICE_TYPE,privateGroupNoticeUrl} from "../../../../lib/hoopgroups/private-group-notice-route.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import {parseChatThread} from "./hoopChatLink.ts";
export { matchesAlertFilter as noticeMatches, matchesAlertSearch as noticeSearchMatches } from "../../../../lib/alerts/list.ts";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type Notice = { id: string; target_type: string; target_id: string; notification_type: string; title: string; body: string; read_at: string | null; created_at: string };
// Chat activity belongs to the HoopChat inbox and its dock badge.
const chatTargets="(conversation,contact_request,dm2_conversation,private_group_event)";
export const NOTIFICATION_PAGE_SIZE = 100;
export type NotificationCursor = Pick<Notice, "created_at" | "id">;
// Keep the original database timestamp, including microseconds, for stable keyset paging.
const cursorTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
export type AlertSession={uid:string;bearer:string;signal:AbortSignal};
export async function verifiedAlertSession(client:SupabaseClient,signal:AbortSignal,expected?:string):Promise<AlertSession>{
 const session=await client.auth.getSession();
 if(signal.aborted||session.error||!session.data.session)throw Error("Sign in again to view alerts.");
 const uid=session.data.session.user.id, token=session.data.session.access_token;
 if(!uuid.test(uid)||!token||(expected&&uid!==expected))throw Error("Verify your account.");
 const identity=await client.auth.getUser(token);
 if(signal.aborted||identity.error||identity.data.user?.id!==uid)throw Error("Verify your account.");
 const latest=await client.auth.getSession();
 if(signal.aborted||latest.error||latest.data.session?.user.id!==uid||latest.data.session.access_token!==token)throw Error("Account session changed.");
 return {uid,bearer:"Bearer "+token,signal};
}
export async function withAlertDeadline<T>(task:(signal:AbortSignal)=>Promise<T>, timeoutMs = 12000):Promise<T>{
 const controller=new AbortController();
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([Promise.resolve().then(()=>task(controller.signal)),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{reject(Error("Alerts are taking too long. Try again."));controller.abort();},timeoutMs);})]);}
 finally{if(timer!==undefined)clearTimeout(timer);controller.abort();}
}
function requireAlertScope(uid:string,scope?:AlertSession){
 if(scope&&(scope.uid!==uid||scope.signal.aborted||!/^Bearer [^\s]+$/.test(scope.bearer)))throw Error("Invalid alert session.");
}
// Only an intentional tap calls this isolated in-app preference RPC. The
// existing chat push opt-in/device registration is completely independent.
export async function setFeedCheckAlertConsent(client:SupabaseClient,uid:string,enabled:boolean,signal:AbortSignal){
 const scope=await verifiedAlertSession(client,signal,uid);
 requireAlertScope(uid,scope);
 const result=await client.rpc("hoopfeed_check_alert_consent",{p_enabled:enabled}).setHeader("Authorization",scope.bearer).abortSignal(signal);
 const latest=await client.auth.getSession();
 if(signal.aborted||latest.error||latest.data.session?.user.id!==uid||"Bearer "+latest.data.session.access_token!==scope.bearer)throw Error("Account changed.");
 if(result.error||result.data!==enabled)throw Error("Check alert preference unavailable.");
 return enabled;
}
export async function readNotifications(client: SupabaseClient, userId: string, before?: NotificationCursor, scope?:AlertSession) {
  if (!uuid.test(userId)) throw new Error("Invalid notification request");
  let query = client.from("notifications").select("id,target_type,target_id,notification_type,title,body,read_at,created_at").eq("user_id", userId).not("target_type","in",chatTargets).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(NOTIFICATION_PAGE_SIZE);
  if (before) {
    if (!uuid.test(before.id) || !cursorTimestamp.test(before.created_at) || !Number.isFinite(Date.parse(before.created_at))) throw new Error("Invalid notification history cursor");
    query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
  }
  requireAlertScope(userId,scope);
  if(scope)query=query.setHeader("Authorization",scope.bearer).abortSignal(scope.signal);
  const result = await query;
  requireAlertScope(userId,scope);
  if (result.error) throw new Error("Alerts could not load. Try again.");
  return ((result.data ?? []) as Notice[]).map(notice=>notice.target_type===PRIVATE_GROUP_NOTICE||notice.notification_type===PRIVATE_GROUP_NOTICE_TYPE
    ? {...notice,title:"New private group activity",body:"Open HoopChat to view it."}
    : notice);
}
export async function readUnreadNotificationCount(client: SupabaseClient, scope: AlertSession): Promise<number> {
  requireAlertScope(scope.uid, scope);
  if (!uuid.test(scope.uid)) throw new Error("Invalid notification request");
  const result = await client.from("notifications").select("id", { count: "exact", head: true })
    .eq("user_id", scope.uid).not("target_type","in",chatTargets).is("read_at", null)
    .setHeader("Authorization", scope.bearer).abortSignal(scope.signal);
  requireAlertScope(scope.uid, scope);
  if (result.error || result.count === null || !Number.isSafeInteger(result.count) || result.count < 0)
    throw new Error("Unread count could not load. Try again.");
  return result.count;
}
export async function markNotificationsRead(client: SupabaseClient, userId: string, now = new Date(), notificationId?: string, scope?:AlertSession) {
  if (!uuid.test(userId)) throw new Error("Invalid notification request");
  if (notificationId && !uuid.test(notificationId)) throw new Error("Invalid notification request");
  const readAt = now.toISOString();
  let query = client.from("notifications").update({ read_at: readAt }).eq("user_id", userId).is("read_at", null);
  if (notificationId) query = query.eq("id", notificationId);
  else query = query.not("target_type","in",chatTargets);
  requireAlertScope(userId,scope);
  if(scope)query=query.setHeader("Authorization",scope.bearer).abortSignal(scope.signal);
  const result = await query.select("id");
  requireAlertScope(userId,scope);
  if (result.error) throw new Error("Alerts could not be marked as read. Try again.");
  return { ids: (result.data ?? []).map(row => row.id as string), readAt };
}
// Stable keyset pages can overlap during concurrent refreshes. Never duplicate
// rows or loop on a page that did not advance the cursor.
export function appendNotificationPage<T extends {id:string}>(previous: readonly T[], older: readonly T[]) {
  const seen = new Set(previous.map(row => row.id));
  const additions = older.filter(row => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
  return { rows: [...previous, ...additions], hasMore: older.length === NOTIFICATION_PAGE_SIZE && additions.length > 0 && additions[additions.length - 1].id === older[older.length - 1].id };
}
export function notificationPath(notice: Pick<Notice, "target_type" | "target_id">, platform: "native" | "web" = "native", privateGroupEnabled=false) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(notice.target_id)) return null;
  switch (notice.target_type) {
    case "follow_event": return parseChatThread(notice.target_id)?(platform==="web"?"/connections?mode=followers&self=1":"/connections?view=followers"):null;
    case "fan_career": return parseChatThread(notice.target_id)?(platform==="web"?"/team-hub#career-following":"/account/career-following"):null;
    case "team": return `/teams/${notice.target_id}`;
    case "coach": return `/coaches/${notice.target_id}`;
    case "league": return `/leagues/${notice.target_id}`;
    case "womens-team": return `/womens/${notice.target_id}`;
    case "feed_post": {
      const id = parseChatThread(notice.target_id);
      return id ? (platform === "web" ? `/feed#post-${id}` : `/feed?post=${id}`) : null;
    }
    case "game": {
      const id = parseChatThread(notice.target_id);
      return id ? (platform === "web" ? `/fan-live/room/${id}` : `/fan-live?gameId=${id}`) : null;
    }
    case "contact_request": return parseChatThread(notice.target_id)?(platform==="web"?"/messages":"/notifications?tab=requests"):null;
    case "conversation": {const id=parseChatThread(notice.target_id);return id?`/messages?thread=${id}`:null;}
    // This recipient-only DM2 notice opens the signed Direct Messages inbox, never a legacy thread or peer-start action.
    case "dm2_conversation": return parseChatThread(notice.target_id)?"/messages?dm=1":null;
    case PRIVATE_GROUP_NOTICE: return privateGroupEnabled?privateGroupNoticeUrl(notice.target_id):null;
    case "group_invite": {const id=parseChatThread(notice.target_id);return id?`/hoopgroups?invitation=${id}`:null;}
    case "group_discussion": {const id=parseChatThread(notice.target_id);return id?`/hoopgroups?channel=${id}`:null;}
    default: return null;
  }
}
export async function refreshGroupAlerts(client:SupabaseClient,scope:AlertSession){
 requireAlertScope(scope.uid,scope);
 const r=await client.rpc("refresh_my_hoop_group_alerts").setHeader("Authorization",scope.bearer).abortSignal(scope.signal);
 requireAlertScope(scope.uid,scope);
 if(r.error||!Number.isInteger(r.data)||r.data<0||r.data>100)throw Error("Group alerts could not be refreshed.");
 return r.data as number;
}

export async function refreshGroupAlertsForInbox(client: SupabaseClient, scope: AlertSession): Promise<boolean> {
  // Group fan-out is optional. Its failure must leave stored alerts available.
  return withAlertDeadline(async deadline => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (scope.signal.aborted || deadline.aborted) return false;
    scope.signal.addEventListener("abort", abort, { once: true });
    deadline.addEventListener("abort", abort, { once: true });
    try {
      await refreshGroupAlerts(client, { ...scope, signal: controller.signal });
      return true;
    } finally {
      scope.signal.removeEventListener("abort", abort);
      deadline.removeEventListener("abort", abort);
    }
  }, 2500).catch(() => false);
}
