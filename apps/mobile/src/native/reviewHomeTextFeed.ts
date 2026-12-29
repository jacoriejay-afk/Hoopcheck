import type { SupabaseClient } from "@supabase/supabase-js";
import { readReviewSession, sameReviewSession } from "../../../../lib/auth/apple-review-context.ts";
import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import type { ReviewDirectoryClub } from "./reviewDirectory.ts";

export type ReviewTextPost={id:string;author_id:string;body:string;created_at:string;expires_at:null;display_name:string|null};
export type ReviewHomeTextFeed={club:ReviewDirectoryClub|null;post:ReviewTextPost|null};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const keys=(value:Record<string,unknown>,expected:string[])=>Object.keys(value).length===expected.length&&expected.every(key=>Object.prototype.hasOwnProperty.call(value,key));
const text=(value:unknown,max=500)=>value===null||typeof value==="string"&&value.length<=max;
const id=(value:unknown):value is string=>typeof value==="string"&&uuid.test(value);
const denied=():never=>{throw Error("Review Home or HoopFeed unavailable.");};
function parse(value:unknown,owner:string):ReviewHomeTextFeed{
 if(!record(value)||!keys(value,["club","post"]))return denied();
 const {club,post}=value;
 if(club!==null&&(!record(club)||!keys(club,["id","name","country","city","league_name"])||!id(club.id)||club.id===owner||
    typeof club.name!=="string"||!club.name.trim()||club.name.length>240||!text(club.country,120)||!text(club.city,160)||!text(club.league_name,240)))return denied();
 if(post!==null&&(!record(post)||!keys(post,["id","author_id","body","created_at","expires_at","display_name"])||
    !id(post.id)||!id(post.author_id)||post.id===owner||post.author_id===owner||post.id===post.author_id||
    (record(club)&&(club.id===post.id||club.id===post.author_id))||
    typeof post.body!=="string"||!post.body.trim()||post.body.length>2000||
    typeof post.created_at!=="string"||!Number.isFinite(Date.parse(post.created_at))||post.expires_at!==null||!text(post.display_name,100)))return denied();
 return {club:club as ReviewDirectoryClub|null,post:post as ReviewTextPost|null};
}
// One signed isolated scalar, never a raw table, production origin, generic
// target/filter, persisted receipt or fallback. Every invocation revalidates
// exact owner and session before and after the genuine lease and SQL read.
export async function readReviewHomeTextFeed(client:SupabaseClient,signal?:AbortSignal,expectedOwner?:string):Promise<ReviewHomeTextFeed>{
 const controller=new AbortController(),abort=()=>controller.abort();
 signal?.addEventListener("abort",abort,{once:true});
 if(signal?.aborted)abort();
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const runtime=nativeEnvironment(),context=runtime.review;
  if(runtime.mode!=="apple-review"||!context||runtime.supabaseUrl!==context.database||controller.signal.aborted)return denied();
  const work=async()=>{
   const initial=await client.auth.getSession(),session=initial.data.session,token=session?.access_token,owner=session?.user.id;
   if(initial.error||!token||!owner||!id(owner)||(expectedOwner!==undefined&&owner!==expectedOwner)||controller.signal.aborted)return denied();
   const anchor=readReviewSession(context,token);
   if(anchor.owner!==owner)return denied();
   const {reviewCohortHeaders}=await import("./reviewCohortClient.ts");
   await reviewCohortHeaders(context,token,fetch,controller.signal);
   const recheck=async()=>{
    const current=await client.auth.getSession(),live=current.data.session?.access_token;
    if(current.error||!live||current.data.session?.user.id!==owner||controller.signal.aborted||
       !sameReviewSession(anchor,readReviewSession(context,live)))return denied();
   };
   await recheck();
   const result=await client.rpc("app_review_home_text_feed_read",{}).setHeader("Authorization",`Bearer ${token}`).abortSignal(controller.signal);
   await recheck();
   if(result.error)return denied();
   const parsed=parse(result.data,owner);
   return parsed;
  };
  return await Promise.race([work(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{abort();reject(Error("Review Home or HoopFeed unavailable."));},15000);})]);
 }finally{clearTimeout(timer);signal?.removeEventListener("abort",abort);abort();}
}

