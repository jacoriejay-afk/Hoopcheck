import {timingSafeEqual} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {sendPregameReminders} from "../../../../lib/game-schedule/pregame-reminders";
export const dynamic="force-dynamic";
export const maxDuration=60;
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(request:NextRequest){
 if(process.env.HOOPDATA_INDEPENDENT_REMINDERS_ENABLED!=="true")return reply({error:"Disabled"},404);
 const secret=process.env.LIVE_SCORES_CRON_SECRET;
 const a=Buffer.from(request.headers.get("authorization")??""),b=Buffer.from("Bearer "+(secret??""));
 if(!secret||a.length!==b.length||!timingSafeEqual(a,b))return reply({error:"Unauthorized"},401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return reply({error:"Configuration required"},503);
 try{
 const db=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
 const processed=await sendPregameReminders(db);
 return reply({ok:true,providerRequests:0,...processed});
 }catch{return reply({error:"Reminder delivery unavailable"},503);}
}
