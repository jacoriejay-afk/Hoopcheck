import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getHoopCheckEntitlements } from "../../../../lib/membership-tier";
import { mentionPrefix, visibleMentionCandidates } from "../../../../lib/hoopfeed/mention-lookup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function reply(body: object, status=200) {
 return NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","Vary":"Authorization"}});
}
const unavailable=()=>reply({ok:false,message:"Mention suggestions are unavailable."},503);

export async function GET(request:Request) {
 // Review-only until real-JWT access, rate limits and account-lifecycle acceptance.
 if(process.env.HOOPCHECK_VERIFIED_MENTION_LOOKUP_ENABLED!=="true")return unavailable();
 try {
  const params=new URL(request.url).searchParams;
  const q=params.getAll("q");
  const prefix=q.length===1?mentionPrefix(q[0]):null;
  if(!prefix)return reply({ok:false,message:"Enter a valid username prefix."},400);
  const token=(request.headers.get("authorization")||"").match(/^Bearer\s+(\S+)$/i)?.[1];
  if(!token)return reply({ok:false,message:"Sign in required."},401);
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,publicKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!publicKey||!serviceKey)return unavailable();
  const options={auth:{autoRefreshToken:false,persistSession:false}};
  const db=createClient(url,serviceKey,options);
  const identity=await db.auth.getUser(token);
  const uid=identity.data.user?.id;
  if(identity.error||!uid)return reply({ok:false,message:"Session expired."},401);
  const viewer=createClient(url,publicKey,{...options,global:{headers:{Authorization:"Bearer "+token}}});
  const [profile,subscription,admin,access]=await Promise.all([
   db.from("profiles").select("account_type,moderation_status").eq("id",uid).maybeSingle(),
   db.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id",uid).maybeSingle(),
   db.from("admin_roles").select("role").eq("user_id",uid),
   viewer.rpc("can_use_unified_hoopfeed")
  ]);
  if(profile.error||subscription.error||admin.error||access.error)return unavailable();
  if(!profile.data||profile.data.account_type!=="player"||profile.data.moderation_status==="suspended"||access.data!==true||!getHoopCheckEntitlements({accountType:profile.data.account_type,subscription:subscription.data,isAdmin:(admin.data||[]).some(row=>String(row.role).trim().toLowerCase()==="admin")}).canWriteHoopFeed)return reply({ok:false,message:"HoopFeed posting access required."},403);

  // The existing SECURITY INVOKER projection enforces public player visibility.
  // Never search raw profiles using a privileged key.
  const result=await viewer.rpc("search_public_players_by_username",{p_username:prefix,p_country:null,p_limit:20,p_offset:0});
  if(result.error||!Array.isArray(result.data)||result.data.length>20)return unavailable();
  const candidates=visibleMentionCandidates(result.data,prefix,uid,[],[],null);
  const ids=candidates.map(row=>row.id);
  const deletion=await db.from("account_deletion_requests").select("user_id").in("user_id",[uid,...ids]).in("status",["pending","processing","failed","completed"]).limit(101);
  if(deletion.error||!Array.isArray(deletion.data)||deletion.data.length>100||deletion.data.some(row=>![uid,...ids].includes(row.user_id)))return unavailable();
  const deleting=deletion.data.map(row=>row.user_id);
  if(deleting.includes(uid))return reply({ok:false,message:"HoopFeed posting access required."},403);
  if(!ids.length)return reply({ok:true,suggestions:[]});
  const [follow,blocks]=await Promise.all([
   db.from("follow_relationships").select("target_id").eq("follower_id",uid).eq("target_type","player").in("target_id",ids).limit(21),
   db.from("user_blocks").select("blocker_id,blocked_id").or(`and(blocker_id.eq.${uid},blocked_id.in.(${ids.join(",")})),and(blocked_id.eq.${uid},blocker_id.in.(${ids.join(",")}))`).limit(41)
  ]);
  if(follow.error||blocks.error||!Array.isArray(follow.data)||!Array.isArray(blocks.data)||follow.data.length>20||blocks.data.length>40)return unavailable();
  if(follow.data.some(row=>!ids.includes(row.target_id))||blocks.data.some(row=>!((row.blocker_id===uid&&ids.includes(row.blocked_id))||(row.blocked_id===uid&&ids.includes(row.blocker_id)))))return unavailable();
  const allowed=follow.data.map(row=>row.target_id);
  const excluded=blocks.data.map(row=>row.blocker_id===uid?row.blocked_id:row.blocker_id);
  // Only followed public players, no self, no bilateral blocks or pending deletion.
  // Never return the reason a candidate is absent, or a blocked/deletion record.
  return reply({ok:true,suggestions:visibleMentionCandidates(result.data,prefix,uid,excluded,deleting,allowed).slice(0,8)});
 }catch{return unavailable();}
}
