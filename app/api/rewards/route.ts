import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { assuranceForVerifiedUser } from "../../../lib/auth/mfa-core";
import { readJsonBody, RequestBodyError } from "../../../lib/server/read-json-body";
import { parseAction,parseDisplay,parseState,rewardsProfileId } from "../../../lib/rewards/volume01";
import { parseRewardsExport } from "../../../lib/rewards/export";

export const dynamic="force-dynamic";
function reply(body:unknown,status=200){
 return NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","Vary":"Authorization"}});
}
const unavailable=()=>reply({error:"Volume 01 rewards are not available yet."},503);
async function scope(request:Request){
 if(process.env.HOOPCHECK_VOLUME01_ENABLED!=="true")return {error:unavailable()};
 const token=/^Bearer ([^\s]{1,16384})$/i.exec(request.headers.get("authorization")||"")?.[1];
 if(!token)return {error:reply({error:"Sign in to use rewards."},401)};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return {error:unavailable()};
 const db=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const checked=await db.auth.getUser(token);
 if(checked.error||!checked.data.user||checked.data.user.is_anonymous===true)return {error:reply({error:"Sign in again."},401)};
 if(assuranceForVerifiedUser(token,checked.data.user).required)return {error:reply({error:"Complete security verification first."},403)};
 return {db};
}
function errorReply(code:string|undefined){
 if(code==="42501")return reply({error:"Rewards access unavailable."},403);
 if(code==="55P03")return reply({error:"Rewards are busy. Try again."},409);
 if(code==="22023")return reply({error:"This reward or action is unavailable."},400);
 return unavailable();
}
export async function GET(request:Request){
 try{
  const query=new URL(request.url).searchParams,profile=query.get("profileId");
  if([...query.keys()].some(k=>k!=="profileId")||query.getAll("profileId").length>1||(profile!==null&&!rewardsProfileId.test(profile)))return reply({error:"Invalid profile."},400);
  const auth=await scope(request);if(!auth.db)return auth.error;
  if(profile!==null){
   const result=await auth.db.rpc("volume01_profile_display",{p_profile:profile}).abortSignal(request.signal);
   if(result.error)return errorReply(result.error.code);
   return result.data===null?reply({display:null}):parseDisplay(result.data)?reply({display:parseDisplay(result.data)}):unavailable();
  }
  const result=await auth.db.rpc("volume01_rewards",{p_action:"status",p_value:null}).abortSignal(request.signal);
  if(result.error)return errorReply(result.error.code);
  const state=parseState(result.data);return state?reply(state):unavailable();
 }catch{return unavailable();}
}
export async function POST(request:Request){
 try{
  if(new URL(request.url).search)return reply({error:"Invalid action."},400);
  if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return reply({error:"JSON required."},415);
  const auth=await scope(request);if(!auth.db)return auth.error;
  const action=parseAction(await readJsonBody(request,512));
  if(!action)return reply({error:"Invalid rewards action."},400);
  const result=await auth.db.rpc("volume01_rewards",{p_action:action.action,p_value:action.value}).abortSignal(request.signal);
  if(result.error)return errorReply(result.error.code);
  if(action.action==="export"){
   const data=parseRewardsExport(result.data);
   return data?reply(data):unavailable();
  }
  const state=parseState(result.data);return state?reply(state):unavailable();
 }catch(error){if(error instanceof RequestBodyError)return reply({error:"Invalid rewards action."},error.status);return unavailable();}
}
