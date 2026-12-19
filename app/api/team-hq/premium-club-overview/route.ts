import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {getActiveMembershipTier} from "../../../../lib/membership-tier";
import {readTrustViewer,trustViewerAuthOptions} from "../../../../lib/server/trust-score-viewer";
import {clubOverviewMax,overviewClubIds,overviewCount,type ClubOverviewRow} from "../../../../lib/team-hq/premium-club-overview";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(request:Request){
 if(process.env.HOOPCHECK_PREMIUM_CLUB_OVERVIEW!=="true")return reply({error:"Unavailable"},404);
 const token=request.headers.get("authorization")?.match(/^Bearer (\S{1,16384})$/i)?.[1];
 if(!token)return reply({error:"Sign in required"},401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return reply({error:"Unavailable"},503);
 const client=createClient(url,key,{auth:trustViewerAuthOptions,global:{headers:{Authorization:"Bearer "+token}}});
 async function authorized(){
  const viewer=await readTrustViewer(client,token!);
  if(!viewer||viewer.accountType!=="club_admin")return null;
  const [m,claims]=await Promise.all([
   client.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id",viewer.id).maybeSingle(),
   client.from("profile_claim_requests").select("entity_id").eq("requester_id",viewer.id).eq("entity_type","team").eq("team_directory","men").eq("status","approved").limit(clubOverviewMax+1),
  ]);
  if(m.error||claims.error||!Array.isArray(claims.data))throw Error("Unavailable");
  if(getActiveMembershipTier(m.data)!=="premium")return null;
  const ids=overviewClubIds(claims.data);
  if(!ids)throw Error("Unavailable");
  return {ownerId:viewer.id,ids};
 }
 try{
  const first=await authorized();
  if(!first)return reply({error:"Premium Club Admin required"},403);
  const clubs:ClubOverviewRow[]=[];
  if(first.ids.length){
   const rows=await client.from("teams").select("id,name").in("id",first.ids).eq("active",true).eq("basketball_type","mens").order("name").limit(clubOverviewMax).abortSignal(request.signal);
   if(rows.error||!Array.isArray(rows.data)||rows.data.length>first.ids.length||rows.data.some(row=>!first.ids.includes(row.id)||typeof row.name!=="string"||!row.name.trim()))return reply({error:"Unavailable"},503);
   const week=new Date(Date.now()-7*86400000).toISOString();
   for(let offset=0;offset<rows.data.length;offset+=4){
    if(request.signal.aborted)return reply({error:"Unavailable"},503);
    const batch=await Promise.all(rows.data.slice(offset,offset+4).map(async row=>{
     const [summary,published,moderator]=await Promise.all([
      client.rpc("get_team_fan_group_summary",{p_team_id:row.id}).abortSignal(request.signal),
      client.from("team_fan_group_posts").select("id",{head:true,count:"exact"}).eq("team_id",row.id).eq("status","published").gte("created_at",week).abortSignal(request.signal),
      client.rpc("is_team_fan_group_moderator",{p_team_id:row.id}).abortSignal(request.signal),
     ]);
     const member=summary.error||!Array.isArray(summary.data)||summary.data.length!==1?null:overviewCount(summary.data[0]?.member_count);
     let pendingJoins:number|null=null,openReports:number|null=null;
     if(!moderator.error&&moderator.data===true){
      const [joins,reports]=await Promise.all([
       client.from("team_fan_group_join_requests").select("id",{head:true,count:"exact"}).eq("team_id",row.id).eq("status","pending").abortSignal(request.signal),
       client.from("team_fan_group_reports").select("id",{head:true,count:"exact"}).eq("team_id",row.id).eq("status","open").abortSignal(request.signal),
      ]);
      const stillModerator=await client.rpc("is_team_fan_group_moderator",{p_team_id:row.id}).abortSignal(request.signal);
      if(!stillModerator.error&&stillModerator.data===true){
       pendingJoins=joins.error?null:overviewCount(joins.count);
       openReports=reports.error?null:overviewCount(reports.count);
      }
     }
     return {id:row.id,name:row.name.trim().slice(0,150),fanMembers:member,publishedWeek:published.error||member===null?null:overviewCount(published.count),pendingJoins,openReports};
    }));
    clubs.push(...batch);
   }
  }
  const current=await authorized();
  if(request.signal.aborted||!current||current.ownerId!==first.ownerId||current.ids.join(",")!==first.ids.join(","))return reply({error:"Club access changed"},403);
  return reply({ownerId:first.ownerId,clubs});
 }catch{return reply({error:"Unavailable"},503);}
}
