import { createClient } from "@supabase/supabase-js";
import { assuranceForVerifiedUser } from "../../../../../lib/auth/mfa-core";
import { confirmReviewRequest, reviewAdmission, reviewCohortFor, reviewRequestSession, requireReviewDatabaseKey, requireReviewHomeFeedOrigin, requireReviewRequestProof, requireReviewSessionLease } from "../../../../../lib/server/apple/review-admission";

export const dynamic="force-dynamic";
const reply=(body:unknown,status:number)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
const deny=()=>reply({error:"Isolated Review Home or HoopFeed unavailable."},403);
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const id=(v:unknown):v is string=>typeof v==="string"&&uuid.test(v);
const text=(v:unknown,max:number)=>v===null||typeof v==="string"&&v.length<=max;
function scalar(v:unknown,owner:string){
 if(!record(v)||!exact(v,["club","post"]))throw Error("Review scalar unavailable");
 const {club,post}=v;
 if(club!==null&&(!record(club)||!exact(club,["id","name","country","city","league_name"])||!id(club.id)||club.id===owner||
    typeof club.name!=="string"||!club.name.trim()||club.name.length>240||!text(club.country,120)||!text(club.city,160)||!text(club.league_name,240)))throw Error("Review scalar unavailable");
 if(post!==null&&(!record(post)||!exact(post,["id","author_id","body","created_at","expires_at","display_name"])||
    !id(post.id)||!id(post.author_id)||post.id===owner||post.author_id===owner||post.id===post.author_id||
    (record(club)&&(club.id===post.id||club.id===post.author_id))||
    typeof post.body!=="string"||!post.body.trim()||post.body.length>2000||
    typeof post.created_at!=="string"||!Number.isFinite(Date.parse(post.created_at))||post.expires_at!==null||!text(post.display_name,100)))throw Error("Review scalar unavailable");
 return {club,post};
}
// Only the already-reviewed signed scalar; no target, filters, token mint,
// provider call, further grants, generic relation, service-role client or fallback.
export async function POST(request:Request){
 const controller=new AbortController(),abort=()=>controller.abort();
 request.signal.addEventListener("abort",abort,{once:true});
 if(request.signal.aborted)abort();
 let timer:ReturnType<typeof setTimeout>|undefined;
 try {
  const admission=reviewAdmission(process.env);
  if(!admission||controller.signal.aborted)return deny();
  const originApproval=requireReviewHomeFeedOrigin(admission,request,process.env);
  const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(!token||!key)return deny();
  requireReviewDatabaseKey(admission,key,"publishable");
  const anchor=reviewRequestSession(admission,request.url,token);
  const cohort=reviewCohortFor(admission,process.env);
  requireReviewRequestProof(admission,request,anchor);
  const scoped=createClient(admission.context.database,key,{global:{headers:{Authorization:`Bearer ${token}`},
    fetch:(input,init)=>fetch(input,{...init,redirect:"error",signal:init?.signal?AbortSignal.any([controller.signal,init.signal]):controller.signal})},
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const live=async(verifiedOwner:string)=>{
   if(controller.signal.aborted)throw Error("Review session unavailable");
   const current=reviewAdmission(process.env);
   if(!current||requireReviewHomeFeedOrigin(current,request,process.env)!==originApproval)throw Error("Review origin changed");
   const c=reviewCohortFor(current,process.env);
   if(c.generation!==cohort.generation||!c.key.equals(cohort.key)||current.context.api!==admission.context.api||current.expiresAt!==admission.expiresAt)throw Error("Review cohort changed");
   confirmReviewRequest(current,anchor,verifiedOwner,token);
   requireReviewRequestProof(current,request,anchor);
  };
  const work=async()=>{
   const auth=await scoped.auth.getUser(token);
   if(auth.error||!auth.data.user||!auth.data.user.email_confirmed_at||auth.data.user.is_anonymous===true||
      assuranceForVerifiedUser(token,auth.data.user).required)return deny();
   const owner=auth.data.user.id;await live(owner);
   const active=await scoped.rpc("confirm_active_account_session");
   const role=await scoped.rpc("get_current_user_admin_role");
   if(active.error||active.data!==true||role.error||role.data!==null)return deny();
   await requireReviewSessionLease(scoped,admission,request,anchor);
   await live(owner);
   const data=await scoped.rpc("app_review_home_text_feed_read",{});
   if(data.error)return deny();
   const result=scalar(data.data,owner);
   await requireReviewSessionLease(scoped,admission,request,anchor);
   await live(owner);
   return reply(result,200);
  };
  return await Promise.race([work(),new Promise<Response>(resolve=>{timer=setTimeout(()=>{abort();resolve(deny());},9000);})]);
 }catch{return deny();}
 finally{clearTimeout(timer);request.signal.removeEventListener("abort",abort);abort();}
}
