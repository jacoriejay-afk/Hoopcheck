import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { readTrustViewer,trustViewerAuthOptions } from "../../../../lib/server/trust-score-viewer";
import { exactPublicProspect,talentHandle,talentRoleForTier } from "../../../../lib/network/premium-talent";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(request:Request){
  if(process.env.HOOPCHECK_PREMIUM_TALENT_WORKBENCH!=="true")return reply({error:"Unavailable"},404);
  const token=request.headers.get("authorization")?.match(/^Bearer (\S{1,16384})$/i)?.[1];
  if(!token)return reply({error:"Sign in required"},401);
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(!url||!key)return reply({error:"Unavailable"},503);
  const client=createClient(url,key,{auth:trustViewerAuthOptions,global:{headers:{Authorization:"Bearer "+token}}});
  async function entitled(){
    const viewer=await readTrustViewer(client,token!);
    if(!viewer)return null;
    // Never turn staff permissions into a paid plan.
    const membership=await client.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id",viewer.id).maybeSingle();
    if(membership.error)throw Error("Membership unavailable");
    const role=talentRoleForTier(viewer.accountType,membership.data);
    return role?{id:viewer.id,role}:null;
  }
  try{
    const viewer=await entitled();
    if(!viewer)return reply({error:"Eligible Premium account required"},403);
    const all=new URL(request.url).searchParams.getAll("username");
    if(all.length>1)return reply({error:"Invalid username"},400);
    const handle=all[0]?.trim().replace(/^@/,"")??"";
    if(all.length && !talentHandle.test(handle))return reply({error:"Invalid username"},400);
    if(!handle)return reply({ownerId:viewer.id,role:viewer.role,prospect:null});
    const found=await client.rpc("search_public_players_by_username",{p_username:handle,p_country:null,p_limit:30,p_offset:0});
    if(found.error||!Array.isArray(found.data))return reply({error:"Unavailable"},503);
    const still=await entitled();
    if(!still||still.id!==viewer.id||still.role!==viewer.role)return reply({error:"Access changed"},403);
    return reply({ownerId:viewer.id,role:viewer.role,prospect:exactPublicProspect(found.data,handle)});
  }catch{return reply({error:"Unavailable"},503);}
}
