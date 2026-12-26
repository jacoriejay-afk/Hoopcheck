import { createClient } from "@supabase/supabase-js";
import {followAccountsEnabled,parseAccountView} from "../../../../lib/follow-account-web-contract";
import { NextResponse } from "next/server";

export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Public agents are explicitly opted-in showcases, NEVER private profiles.
 * Server key remains server-only; role and moderation checks stay enforced.
 */
export async function GET(request:Request){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)return NextResponse.json({error:"Directory temporarily unavailable."},{status:503});
  const id=new URL(request.url).searchParams.get("id");
  if(id&&!uuid.test(id))return NextResponse.json({error:"Invalid professional."},{status:400});
  try{
    let accountView:ReturnType<typeof parseAccountView>|null=null;
    let recheckAccountView:(()=>Promise<ReturnType<typeof parseAccountView>>)|null=null;
    if(followAccountsEnabled&&id){
      const publishable=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if(!publishable)return NextResponse.json({error:"Showcase unavailable."},{status:503});
      const auth=request.headers.get("authorization");
      if(auth&&!/^Bearer [^\s]+$/.test(auth))return NextResponse.json({error:"Showcase unavailable."},{status:401});
      const caller=createClient(url,publishable,{auth:{persistSession:false,autoRefreshToken:false},...(auth?{global:{headers:{Authorization:auth}}}:{})});
      recheckAccountView=async()=>{
        // Own-profile exemption requires a verified identity, never a decoded
        // untrusted JWT, caller-provided ID, or privileged service client.
        const identity=auth?await caller.auth.getUser(auth.slice(7)):null;
        if(auth&&(identity?.error||!identity?.data.user))throw Error("Showcase unavailable.");
        const own=identity?.data.user?.id===id;
        const result=await caller.rpc("public_follow_account_view",{p_target_id:id});
        if(result.error)throw Error("Showcase unavailable.");
        return parseAccountView(result.data,own,!auth);
      };
      accountView=await recheckAccountView();
    }
    const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    let query=db.from("agent_showcases").select(
      "profile_id,public_name,agency_name,headline,description,country,website_url,is_published,review_status,reviewed_at,profiles!agent_showcases_profile_id_fkey!inner(id,account_type,moderation_status,identity_verification_status)"
    ).eq("is_published",true).in("profiles.account_type",["agent","scout"])
     .eq("profiles.moderation_status","normal");
    if(id)query=query.eq("profile_id",id);
    const {data,error}=await query.order("created_at",{ascending:false}).limit(id?1:200);
    if(error)throw error;
    // Re-check current caller visibility after the privileged consented-showcase lookup
    // and before any private detail fields can be serialized. Fail closed on errors.
    if(recheckAccountView)accountView=await recheckAccountView();
    const people=(data||[]).flatMap(row=>{
      const p=Array.isArray(row.profiles)?row.profiles[0]:row.profiles;
      if(!p||!["agent","scout"].includes(p.account_type)||p.moderation_status!=="normal"||!row.is_published)return [];
      return [{
        id:row.profile_id,display_name:row.public_name,username:null,avatar_url:null,
        country:accountView&&!accountView.content_allowed?null:row.country,bio:row.description,experience_summary:accountView&&!accountView.content_allowed?null:row.headline,
        agency_name:accountView&&!accountView.content_allowed?null:row.agency_name,website_url:accountView&&!accountView.content_allowed?null:row.website_url,account_type:p.account_type,
        identity_checked:(!accountView||accountView.content_allowed)&&p.identity_verification_status==="verified",
        professionally_reviewed:(!accountView||accountView.content_allowed)&&row.review_status==="approved"&&Boolean(row.reviewed_at)
      }];
    });
    return NextResponse.json(id?(people.length?{person:people[0],...(accountView?{account_view:accountView}:{})}:{error:"Showcase unavailable."}):{people},{
      status:id&&!people.length?404:200,headers:{"Cache-Control":"private, no-store"}
    });
  }catch(error){console.error("Public agent showcase failed",error);return NextResponse.json({error:"Directory unavailable."},{status:503});}
}
