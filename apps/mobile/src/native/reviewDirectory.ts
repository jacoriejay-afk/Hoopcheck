import type { SupabaseClient } from "@supabase/supabase-js";
import { readReviewSession, sameReviewSession } from "../../../../lib/auth/apple-review-context.ts";
import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";

export type ReviewDirectoryClub={id:string;name:string;country:string|null;city:string|null;league_name:string|null};
export type ReviewDirectoryPeer={id:string;display_name:string|null;username:string|null;country:string|null;player_verified:boolean|null;free_agent:boolean|null};
export type ReviewDirectoryReview={id:string;title:string|null;body:string|null;overall_rating:number|null;created_at:string;player_season:string|null;is_anonymous:boolean};
export type ReviewDirectory={club:ReviewDirectoryClub;peer:ReviewDirectoryPeer;review:ReviewDirectoryReview|null};

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const keys=(value:Record<string,unknown>,expected:string[])=>Object.keys(value).length===expected.length&&expected.every(key=>Object.prototype.hasOwnProperty.call(value,key));
const text=(value:unknown,max=500)=>value===null||typeof value==="string"&&value.length<=max;
const id=(value:unknown):value is string=>typeof value==="string"&&uuid.test(value);
const denied=():never=>{throw Error("Review directory unavailable.");};
function parse(value:unknown,owner:string):ReviewDirectory{
 if(!record(value)||!keys(value,["club","peer","review"]))return denied();
 const {club,peer,review}=value;
 if(!record(club)||!keys(club,["id","name","country","city","league_name"])||!id(club.id)||club.id===owner||
    typeof club.name!=="string"||!club.name.trim()||club.name.length>240||!text(club.country,120)||!text(club.city,160)||!text(club.league_name,240)||
    !record(peer)||!keys(peer,["id","display_name","username","country","player_verified","free_agent"])||!id(peer.id)||peer.id===owner||peer.id===club.id||
    !text(peer.display_name,100)||!text(peer.username,100)||!text(peer.country,120)||
    (peer.player_verified!==null&&typeof peer.player_verified!=="boolean")||(peer.free_agent!==null&&typeof peer.free_agent!=="boolean"))return denied();
 if(review!==null&&(!record(review)||!keys(review,["id","title","body","overall_rating","created_at","player_season","is_anonymous"])||
    !id(review.id)||[owner,club.id,peer.id].includes(review.id)||!text(review.title,500)||!text(review.body,20000)||!text(review.player_season,120)||
    !(review.overall_rating===null||typeof review.overall_rating==="number"&&Number.isFinite(review.overall_rating)&&review.overall_rating>=0&&review.overall_rating<=5)||
    typeof review.created_at!=="string"||!Number.isFinite(Date.parse(review.created_at))||typeof review.is_anonymous!=="boolean"))return denied();
 return {club:club as ReviewDirectoryClub,peer:peer as ReviewDirectoryPeer,review:review as ReviewDirectoryReview|null};
}
// One signed isolated scalar, never a raw table, production origin, generic
// target/filter, persisted receipt or fallback. Every invocation revalidates
// exact owner and session before and after the genuine lease and SQL read.
export async function readReviewDirectory(client:SupabaseClient,signal?:AbortSignal,expectedOwner?:string,includeReview=false):Promise<ReviewDirectory>{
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
   const result=await client.rpc("app_review_directory_read",{p_include_review:includeReview}).setHeader("Authorization",`Bearer ${token}`).abortSignal(controller.signal);
   await recheck();
   if(result.error)return denied();
   const parsed=parse(result.data,owner);
   if(!includeReview&&parsed.review!==null)return denied();
   return parsed;
  };
  return await Promise.race([work(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{abort();reject(Error("Review directory unavailable."));},15000);})]);
 }finally{clearTimeout(timer);signal?.removeEventListener("abort",abort);abort();}
}
