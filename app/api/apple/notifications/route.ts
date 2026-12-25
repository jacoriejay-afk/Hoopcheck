import { reviewAdmission, reviewCohortFor, requireReviewDatabaseKey } from "../../../../lib/server/apple/review-admission";
import { createClient } from "@supabase/supabase-js";
import { appleNotification } from "../../../../lib/server/apple/service";
import { probeEnabled,verifyProbeNotification } from "../../../../lib/server/apple/notification-probe";
import { appleReply,appleFailure,appleJson } from "../../../../lib/server/apple/http";
export const dynamic="force-dynamic";
export async function POST(request:Request){try{
 const body=await appleJson(request);
 if(probeEnabled()){
  if(await verifyProbeNotification(body.signedPayload))return appleReply({received:true});
  return appleReply({error:"Only signed production test notifications are accepted while billing is held."},503);
 }
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return appleReply({error:"Notification verification is unavailable."},503);
 const review=reviewAdmission(process.env);
 if(review){reviewCohortFor(review,process.env);requireReviewDatabaseKey(review,key,"service");}
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 return appleReply(await appleNotification(db,body.signedPayload as string));
}catch(error){return appleFailure(error);}}
