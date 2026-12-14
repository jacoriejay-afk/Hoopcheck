import type {SupabaseClient} from "@supabase/supabase-js";
import {awaitAbortable} from "./awaitAbortable.ts";
import {nativeVerifiedRosterEnabled} from "./verifiedClubRoster.ts";

export type RosterDispute={affiliation_id:string;dispute_id:string;owner_id:string;team_name:string;reason:string};
export type RosterDisputeAction={action:"queue"}|{action:"uphold"|"reject";id:string};
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const text=(v:unknown,max:number):v is string=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const fail=()=>Error("Roster dispute request not confirmed. Refresh before retrying.");
export function parseRosterDisputes(value:unknown):RosterDispute[]{
 if(!Array.isArray(value)||value.length>100)throw fail();
 const seen=new Set<string>();
 return value.map(e=>{
  if(!record(e)||Object.keys(e).length!==5||!uuid(e.affiliation_id)||!uuid(e.dispute_id)||!uuid(e.owner_id)||
     !text(e.team_name,200)||!text(e.reason,1000)||seen.has(e.dispute_id.toLowerCase()))throw fail();
  seen.add(e.dispute_id.toLowerCase());
  return {affiliation_id:e.affiliation_id,dispute_id:e.dispute_id,owner_id:e.owner_id,team_name:e.team_name,reason:e.reason};
 });
}
export function confirmRosterDisputeDecision(ack:unknown,rows:readonly RosterDispute[],action:"uphold"|"reject",id:string):boolean{
 return uuid(id)&&record(ack)&&Object.keys(ack).length===2&&ack.id===id&&
  ack.status===(action==="uphold"?"upheld":"rejected")&&
  !rows.some(row=>row.dispute_id.toLowerCase()===id.toLowerCase());
}
// The existing dispatcher performs the administrator, active session, MFA,
// self-review and canonical-affiliation checks for every call. Do not read
// private dispute tables or grant a moderator administrative access here.
export async function requestRosterDisputes(client:SupabaseClient,owner:string,op:RosterDisputeAction,signal:AbortSignal,enabled=nativeVerifiedRosterEnabled):Promise<RosterDispute[]>{
 if(!enabled||!uuid(owner)||signal.aborted||!["queue","uphold","reject"].includes(op.action)||
    (op.action!=="queue"&&!uuid(op.id)))throw fail();
 const bounded=<T>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,signal,"Roster dispute request not confirmed");
 const first=await bounded(()=>client.auth.getSession()),token=first.data.session?.access_token;
 if(first.error||first.data.session?.user.id!==owner||!token||token.length>8192||/\s/.test(token))throw fail();
 const actual=await bounded(()=>client.auth.getUser(token));
 if(actual.error||actual.data.user?.id!==owner||actual.data.user.is_anonymous===true)throw fail();
 const assertCurrent=async()=>{
  const now=await bounded(()=>client.auth.getSession());
  if(now.error||now.data.session?.user.id!==owner||now.data.session.access_token!==token||signal.aborted)throw fail();
 };
 const call=async(action:RosterDisputeAction["action"],id?:string)=>{
  await assertCurrent();
  const r=await bounded(()=>client.rpc("club_roster_execute",{p_action:action,p_id:id??null,p_reason:null}).setHeader("Authorization","Bearer "+token).abortSignal(signal));
  await assertCurrent();if(r.error)throw fail();
  return r.data as unknown;
 };
 const read=async()=>{
  const rows=parseRosterDisputes(await call("queue"));
  if(rows.some(row=>row.owner_id.toLowerCase()===owner.toLowerCase()))throw fail();
  return rows;
 };
 const before=await read();
 if(op.action==="queue")return before;
 if(!before.some(row=>row.dispute_id===op.id))throw fail();
 const ack=await call(op.action,op.id);
 const after=await read();
 if(!confirmRosterDisputeDecision(ack,after,op.action,op.id))throw fail();
 return after;
}
