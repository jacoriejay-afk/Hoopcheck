import {appleReply} from "../../../../lib/server/apple/http";
import {probeEnabled,probeAuthorized,runNotificationProbe} from "../../../../lib/server/apple/notification-probe";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=60;
export async function POST(request:Request){
 if(!probeEnabled())return appleReply({ok:false,code:"disabled"},404);
 if(!probeAuthorized(request.headers.get("authorization")))return appleReply({ok:false,code:"unauthorized"},401);
 try{
  const delivered=await runNotificationProbe();
  return appleReply({ok:delivered,notificationTest:delivered?"verified":"unconfirmed"},delivered?200:503);
 }catch{return appleReply({ok:false,code:"apple_test_unconfirmed"},503);}
}
