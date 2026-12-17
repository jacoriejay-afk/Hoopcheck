import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { assuranceForVerifiedUser } from "../../../../lib/auth/mfa-core";
import { readJsonBody, RequestBodyError } from "../../../../lib/server/read-json-body";
import { badgeAction,badgeCase,badgeOption,badgeProfileId } from "../../../../lib/community/premium-badges-contract";

export const dynamic="force-dynamic";
function reply(body:unknown,status=200){
 return NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","Vary":"Authorization"}});
}
const unavailable=()=>reply({error:"Badge case is unavailable."},503);
async function scope(request:Request){
 if(process.env.HOOPCHECK_PROFILE_BADGES_ENABLED!=="true")return {error:unavailable()};
 const bearer=/^Bearer ([^\s]{1,16384})$/i.exec(request.headers.get("authorization")||"")?.[1];
 if(!bearer)return {error:reply({error:"Sign in to use badges."},401)};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return {error:unavailable()};
 const db=createClient(url,key,{global:{headers:{Authorization:"Bearer "+bearer}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const {data,error}=await db.auth.getUser(bearer);
 if(error||!data.user||data.user.is_anonymous===true)return {error:reply({error:"Sign in again to use badges."},401)};
 try{
  if(assuranceForVerifiedUser(bearer,data.user).required)return {error:reply({error:"Complete security verification first."},403)};
 }catch{return {error:reply({error:"Sign in again to use badges."},401)};}
 return {db};
}
function mutationError(code?:string){
 if(code==="42501")return reply({error:"This badge is unavailable for your account or membership."},403);
 if(code==="55P03")return reply({error:"Your badge case is busy. Try again."},409);
 if(code==="22023")return reply({error:"Invalid badge selection."},400);
 return unavailable();
}
export async function GET(request:Request){
 try{
  const search=new URL(request.url).searchParams;
  const profileId=search.get("profileId");
  if([...search.keys()].some(k=>k!=="profileId")||search.getAll("profileId").length>1||profileId!==null&&!badgeProfileId.test(profileId))
   return reply({error:"Invalid profile."},400);
  const checked=await scope(request);
  if(!checked.db)return checked.error;
  if(profileId!==null){
   const result=await checked.db.rpc("get_public_premium_badge",{p_profile_id:profileId}).abortSignal(request.signal);
   if(result.error)return unavailable();
   if(result.data===null)return reply({selected:null});
   const selected=badgeOption(result.data);
   return selected?reply({selected}):unavailable();
  }
  const result=await checked.db.rpc("profile_premium_badges").abortSignal(request.signal);
  if(result.error)return mutationError(result.error.code);
  const payload=badgeCase(result.data);
  return payload?reply(payload):unavailable();
 }catch{return unavailable();}
}
export async function POST(request:Request){
 try{
  if(new URL(request.url).search)return reply({error:"Invalid badge action."},400);
  if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
   return reply({error:"Badge actions require JSON."},415);
  const checked=await scope(request);
  if(!checked.db)return checked.error;
  const action=badgeAction(await readJsonBody(request,512));
  if(!action)return reply({error:"Invalid badge action."},400);
  const result=await checked.db.rpc("set_profile_premium_badge",{p_badge_id:action.badgeId,p_action:action.action}).abortSignal(request.signal);
  if(result.error)return mutationError(result.error.code);
  const payload=badgeCase(result.data);
  return payload?reply(payload):unavailable();
 }catch(error){
  if(error instanceof RequestBodyError)return reply({error:"Invalid badge action."},error.status);
  return unavailable();
 }
}
