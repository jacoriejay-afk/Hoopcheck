import {appleReply} from "../../../../lib/server/apple/http";
import {probeDiagnostic,probeAuthorized,checkProbeConfiguration,runNotificationProbe,ProbeError} from "../../../../lib/server/apple/notification-probe";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=60;
export async function POST(request:Request){
 if(!probeAuthorized(request.headers.get("authorization")))return appleReply({ok:false,code:"unauthorized"},401);
 const diagnostic=probeDiagnostic();
 if(diagnostic)return appleReply({ok:false,code:diagnostic},404);
 try{
  const mode=request.headers.get("x-hoopcheck-probe-mode");
  if(mode==="preflight"){
   checkProbeConfiguration();
   return appleReply({ok:true,notificationTest:"preflight_ready"});
  }
  if(mode!=="verify")return appleReply({ok:false,code:"apple_test_unconfirmed"},400);
  await runNotificationProbe();
  return appleReply({ok:true,notificationTest:"verified"});
 }catch(error){return appleReply({ok:false,code:error instanceof ProbeError?error.code:"apple_test_unconfirmed"},503);}
}
