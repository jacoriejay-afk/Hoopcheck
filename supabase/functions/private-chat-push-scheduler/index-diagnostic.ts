import {createClient} from "npm:@supabase/supabase-js@2.76.1";
import {runPrivateChatPush,runPrivateChatPushBatch,pushDiagnosticCode} from "../../../scripts/run-private-chat-push.mjs";
import {createPrivateChatScheduler} from "./handler.mjs";
// Isolated diagnostic only, after the same project-bound HMAC authorization.
// Never send or check a real ticket: local configuration preflight only.
// No raw exceptions, input, token, keys, or claims in responses or logs.
Deno.serve(async request=>{
 let diagnostic="not_authorized";
 const handler=createPrivateChatScheduler({env:Deno.env.toObject(),createClient,runBatch:async input=>{
   if(input.mode!=="receipt"){diagnostic="receipt_only";throw Error("diagnostic receipt only");}
   try{await runPrivateChatPush({env:input.env,mode:"preflight",createClient});diagnostic="configuration_validated_only";}
   catch(e){diagnostic=pushDiagnosticCode(e);throw Error("isolated preflight failed");}
   return {outcome:"idle",processed:0};
 }});
 const res=await handler(request);
 if(diagnostic==="not_authorized")return res;
 return new Response(JSON.stringify({code:diagnostic}),{status:res.status,headers:{"content-type":"application/json","cache-control":"no-store"}});
});