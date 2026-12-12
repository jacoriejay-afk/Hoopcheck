import type {SupabaseClient} from "@supabase/supabase-js";
import {awaitAbortable} from "./awaitAbortable.ts";
export const nativeVerifiedRosterEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_VERIFIED_ROSTER_ENABLED==="true";
const uuid=(value:unknown):value is string=>typeof value==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max:number):value is string=>typeof value==="string"&&value.trim().length>0&&value.length<=max;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
export type PlayerRosterEntry={affiliation_id:string;team_id:string;team_name:string;relationship:"current"|"former";verified:boolean;shared:boolean;dispute_status:"none"|"pending"|"upheld"|"rejected"};
export type ClubRosterEntry={affiliation_id:string;player_name:string};
export type RosterEntry=PlayerRosterEntry|ClubRosterEntry;
export type RosterAction={action:"mine"}|{action:"club";id:string}|{action:"share"|"unshare";id:string}|{action:"dispute";id:string;reason:string};
const fail=()=>Error("Roster request not confirmed. Refresh before retrying.");
export function parseRosterRows(value:unknown,kind:"player"|"club"):RosterEntry[]{
 if(!Array.isArray(value)||value.length>200)throw fail();
 const seen=new Set<string>();
 return value.map(row=>{
  if(!record(row)||!uuid(row.affiliation_id)||seen.has(row.affiliation_id.toLowerCase()))throw fail();
  seen.add(row.affiliation_id.toLowerCase());
  if(kind==="club"){
   if(Object.keys(row).length!==2||!text(row.player_name,120))throw fail();
   return {affiliation_id:row.affiliation_id,player_name:row.player_name};
  }
  if(Object.keys(row).length!==7||!uuid(row.team_id)||!text(row.team_name,200)||
    (row.relationship!=="current"&&row.relationship!=="former")||typeof row.verified!=="boolean"||typeof row.shared!=="boolean"||
    typeof row.dispute_status!=="string"||!["none","pending","upheld","rejected"].includes(row.dispute_status))throw fail();
  return {affiliation_id:row.affiliation_id,team_id:row.team_id,team_name:row.team_name,relationship:row.relationship,verified:row.verified,shared:row.shared,dispute_status:row.dispute_status as PlayerRosterEntry["dispute_status"]};
 });
}
/** Shared web/native receipt checks for private affiliation changes. */
export function confirmAffiliationChange(ack:unknown,rows:readonly RosterEntry[],action:"share"|"unshare"|"dispute",id:string):boolean{
 if(!uuid(id)||!record(ack)||Object.keys(ack).length!==2||!uuid(ack.id))return false;
 if(action==="dispute"?ack.status!=="pending":ack.id!==id||ack.shared!==(action==="share"))return false;
 const matching=rows.filter((row):row is PlayerRosterEntry=>"shared" in row&&row.affiliation_id===id);
 if(matching.length!==1)return false;
 const row=matching[0];
 return action==="dispute"?row.dispute_status==="pending"&&!row.shared:
  action==="unshare"?!row.shared:row.shared&&row.verified&&row.relationship==="current"&&row.dispute_status!=="pending";
}
// The shared database dispatcher is authoritative for role/claim/MFA/consent.
// Never take owner from the payload, read raw affiliation tables, or retry a
// write with a different token. The caller must reload after uncertain writes.
export async function requestVerifiedRoster(client:SupabaseClient,owner:string,operation:RosterAction,signal:AbortSignal,enabled=nativeVerifiedRosterEnabled):Promise<RosterEntry[]>{
 if(!enabled||!uuid(owner)||signal.aborted)throw fail();
 if(operation.action!=="mine"&&!uuid(operation.id))throw fail();
 if(operation.action==="dispute"&&(!text(operation.reason,1000)||operation.reason.trim().length<10))throw fail();
 const bounded=<T>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,signal,"Roster request not confirmed. Refresh before retrying.");
 const first=await bounded(()=>client.auth.getSession()),token=first.data.session?.access_token;
 if(first.error||first.data.session?.user.id!==owner||!token||token.length>8192||/\s/.test(token))throw fail();
 const user=await bounded(()=>client.auth.getUser(token));
 if(user.error||user.data.user?.id!==owner||user.data.user.is_anonymous===true)throw fail();
 const assertCurrent=async()=>{
  const now=await bounded(()=>client.auth.getSession());
  if(now.error||now.data.session?.user.id!==owner||now.data.session.access_token!==token||signal.aborted)throw fail();
 };
 async function call(op:RosterAction):Promise<unknown>{
  await assertCurrent();
  const result=await bounded(()=>client.rpc("club_roster_execute",{p_action:op.action,p_id:op.action==="mine"?null:op.id,p_reason:op.action==="dispute"?op.reason.trim():null}).setHeader("Authorization","Bearer "+token).abortSignal(signal));
  await assertCurrent();
  if(result.error)throw fail();
  return result.data;
 }
 if(operation.action==="mine"||operation.action==="club")return parseRosterRows(await call(operation),operation.action==="mine"?"player":"club");
 const ack=await call(operation);
 if(!record(ack)||Object.keys(ack).length!==2||!uuid(ack.id)||(operation.action==="dispute"?ack.status!=="pending":ack.id!==operation.id||ack.shared!==(operation.action==="share")))throw fail();
 const rows=parseRosterRows(await call({action:"mine"}),"player");
 if(!confirmAffiliationChange(ack,rows,operation.action,operation.id))throw fail();
 return rows;
}
