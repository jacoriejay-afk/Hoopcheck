import type {SupabaseClient} from "@supabase/supabase-js";
import {awaitAbortable} from "./awaitAbortable.ts";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type SafetyAction={owner:string;space:string;channel:string;post:string;author:string;action:"report"|"block";reason?:string};
// All reads and writes use the initiating bearer and caller RLS. Never
// acknowledge a mutation if session, channel, membership or post changed.
export async function submitGroupSafetyAction(client:SupabaseClient,op:SafetyAction,bearer:string,signal:AbortSignal,current:()=>Promise<boolean>){
 const fail=()=>Error("Group safety action not confirmed.");
 const check=async()=>{if(signal.aborted||!await current()||signal.aborted)throw fail();};
 const bound=<T>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,signal,"Group safety action not confirmed.");
 if(![op.owner,op.space,op.channel,op.post,op.author].every(v=>typeof v==="string"&&uuid.test(v))||op.owner===op.author||!["report","block"].includes(op.action)||!/^Bearer [^\s]{1,16384}$/.test(bearer))throw fail();
 const reason=op.reason?.trim();
 if(op.action==="report"&&(!reason||reason.length<3||reason.length>350))throw fail();
 await check();
 const [member,channel,post]=await bound(()=>Promise.all([
  client.from("hoop_group_members").select("space_id").eq("space_id",op.space).eq("user_id",op.owner).setHeader("Authorization",bearer).abortSignal(signal).maybeSingle(),
  client.from("hoop_group_channels").select("id,space_id").eq("id",op.channel).eq("space_id",op.space).setHeader("Authorization",bearer).abortSignal(signal).maybeSingle(),
  client.from("hoop_group_posts").select("id,author_id,channel_id,moderation_status").eq("id",op.post).eq("channel_id",op.channel).setHeader("Authorization",bearer).abortSignal(signal).maybeSingle()
 ]));
 if(member.error||member.data?.space_id!==op.space||channel.error||channel.data?.id!==op.channel||channel.data?.space_id!==op.space||post.error||post.data?.id!==op.post||post.data?.author_id!==op.author||post.data?.channel_id!==op.channel||post.data?.moderation_status!=="approved")throw fail();
 await check();
 const r=await bound(()=>op.action==="report"
  ?client.from("hoop_group_reports").insert({post_id:op.post,reporter_id:op.owner,reason}).setHeader("Authorization",bearer).abortSignal(signal)
  :client.from("hoop_group_blocks").insert({blocker_id:op.owner,blocked_id:op.author}).setHeader("Authorization",bearer).abortSignal(signal));
 if(r.error&&r.error.code!=="23505")throw fail();
 await check();
 const receipt=await bound(async()=>op.action==="report"
  ?client.from("hoop_group_reports").select("post_id,reporter_id").eq("post_id",op.post).eq("reporter_id",op.owner).setHeader("Authorization",bearer).abortSignal(signal).maybeSingle()
  :client.from("hoop_group_blocks").select("blocker_id,blocked_id").eq("blocker_id",op.owner).eq("blocked_id",op.author).setHeader("Authorization",bearer).abortSignal(signal).maybeSingle());
 if(receipt.error||!receipt.data)throw fail();
 const value=receipt.data as Record<string,unknown>;
 if(op.action==="report"?(value.post_id!==op.post||value.reporter_id!==op.owner):(value.blocker_id!==op.owner||value.blocked_id!==op.author))throw fail();
 await check();
}
