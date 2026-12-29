import type { SupabaseClient } from "@supabase/supabase-js";
import { readReviewSession, sameReviewSession } from "../../../../lib/auth/apple-review-context.ts";
import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";

export type ReviewOwnProfile = Readonly<Record<string,unknown> & { id:string; account_type:"player" }>;
type Result = {data:ReviewOwnProfile|null;error:{message:string}|null};

// Dedicated isolated signed scalar read only. Never call ordinary get_own_profile,
// raw tables, production URL, service role, or compatibility HTTP fallback.
export async function getReviewOwnProfile(client:SupabaseClient, owner:string):Promise<Result> {
 const controller=new AbortController();
 let timer:ReturnType<typeof setTimeout>|undefined;
 const denied=():never=>{throw Error("Review profile unavailable.");};
 try{
  const runtime=nativeEnvironment(),context=runtime.review;
  if(runtime.mode!=="apple-review"||!context||runtime.supabaseUrl!==context.database)return denied();
  const work=async():Promise<Result>=>{
   const initial=await client.auth.getSession(), token=initial.data.session?.access_token;
   if(initial.error||!token||initial.data.session?.user.id!==owner||controller.signal.aborted)return denied();
   const anchor=readReviewSession(context,token);
   if(anchor.owner!==owner)return denied();
   // The existing signed cohort issuer must establish a genuine lease, not
   // merely a local token shape. No proof or session is persisted by this read.
   const {fetch:reviewFetch}=await import("expo/fetch");
   const {reviewCohortHeaders}=await import("./reviewCohortClient.ts");
   await reviewCohortHeaders(context,token,reviewFetch,controller.signal);
   const recheck=async()=>{
    const current=await client.auth.getSession(), live=current.data.session?.access_token;
    if(current.error||!live||current.data.session?.user.id!==owner||controller.signal.aborted||
       !sameReviewSession(anchor,readReviewSession(context,live)))return denied();
   };
   await recheck();
   const result=await client.rpc("app_review_own_profile_read",{}).setHeader("Authorization",`Bearer ${token}`).abortSignal(controller.signal);
   await recheck();
   const data:unknown=result.data;
   if(result.error||!data||typeof data!=="object"||Array.isArray(data)||!("id" in data)||data.id!==owner||
      !("account_type" in data)||data.account_type!=="player")return denied();
   return {data:data as ReviewOwnProfile,error:null};
  };
  return await Promise.race([work(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error("Review profile unavailable."));},15000);})]);
 }catch{return {data:null,error:{message:"Review profile unavailable."}};}
 finally{clearTimeout(timer);}
}
