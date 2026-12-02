import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {native2MediaSessionAllowed} from "../../../../lib/native2/media-session";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const fail=(status:number)=>NextResponse.json({error:"Attendance queue unavailable"},{status,headers});
export async function GET(request:Request){
 if(process.env.NATIVE2_ARENA_REVIEW_ENABLED!=="true")return fail(404);
 const token=/^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!token)return fail(401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key||!service)return fail(503);
 try{
  const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
  const scoped=createClient(url,key,{auth,global:{headers:{Authorization:"Bearer "+token}}});
  const identity=await scoped.auth.getUser(token),reviewer=identity.data.user;
  if(identity.error||!reviewer)return fail(401);
  async function allowed(){
   if(!reviewer||!await native2MediaSessionAllowed(scoped,token!,reviewer))return false;
   const role=await scoped.rpc("get_current_user_admin_role");
   return !role.error&&role.data==="admin";
  }
  if(!await allowed())return fail(403);
  const admin=createClient(url,service,{auth});
  const pending=await admin.from("native2_arena_checkins").select("id,user_id,game_id,venue_id,checked_in_at").eq("status","pending").neq("user_id",reviewer.id).not("venue_id","is",null).not("consent_recorded_at","is",null).order("checked_in_at",{ascending:true}).order("id",{ascending:true}).limit(25);
  if(pending.error)return fail(503);
  // Deliberately bounded queue; evidence remains server sourced. Do not return
  // account identifiers, external source references, location or event digests.
  const rows=await Promise.all((pending.data??[]).map(async row=>{
   const [venue,evidence]=await Promise.all([
    admin.from("native2_arena_game_venues").select("venue_name").eq("game_id",row.game_id).eq("venue_id",row.venue_id).eq("enabled",true).maybeSingle(),
    admin.from("native2_arena_attestations").select("id,observed_at").eq("user_id",row.user_id).eq("game_id",row.game_id).eq("venue_id",row.venue_id).order("observed_at",{ascending:false}).limit(10)
   ]);
   if(venue.error||evidence.error)throw Error("Unavailable");
   return {checkinId:row.id,gameId:row.game_id,checkedInAt:row.checked_in_at,venueName:venue.data?.venue_name??null,attestations:(evidence.data??[]).map(a=>({id:a.id,observedAt:a.observed_at}))};
  }));
  if(!await allowed())return fail(403);
  return NextResponse.json({rows},{headers});
 }catch{return fail(503);}
}
