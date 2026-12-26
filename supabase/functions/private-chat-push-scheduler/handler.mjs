// A scheduled wake-up has no notification data or recipient. The existing
// database leases and worker remain the only providers of delivery authorization.
const refs=new Set(["oibsppyngtbfaitlxlvl","ucbdceaieyenljcwlhnj"]);
const enc=new TextEncoder();
const secretFormat=/^[0-9a-f]{64}$/;
const tsFormat=/^[1-9][0-9]{9}$/;
const asBytes=value=>Uint8Array.from(value.match(/../g),pair=>parseInt(pair,16));
const result=(status,code)=>new Response(JSON.stringify({code}),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
export function createPrivateChatScheduler({env,runBatch,createClient,now=Date.now}){
 return async request=>{
  if(request.method!=="POST")return result(405,"method");
  const ref=env.HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF;
  const key=env.HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_SECRET;
  if(env.HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_ENABLED!=="true"||
     !refs.has(ref)||env.SUPABASE_URL!=="https://"+ref+".supabase.co"||!secretFormat.test(key??""))return result(503,"held");
  const mode=request.headers.get("x-hoopcheck-mode")??"";
  const timestamp=request.headers.get("x-hoopcheck-timestamp")??"";
  const signature=request.headers.get("x-hoopcheck-signature")??"";
  if(!["send","receipt","both"].includes(mode)||!tsFormat.test(timestamp)||!secretFormat.test(signature)||Math.abs(Math.floor(now()/1000)-Number(timestamp))>90)return result(401,"unauthorized");
  try{
   const signer=await crypto.subtle.importKey("raw",enc.encode(key),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
   if(!await crypto.subtle.verify("HMAC",signer,asBytes(signature),enc.encode("v1:"+ref+":"+mode+":"+timestamp)))return result(401,"unauthorized");
  }catch{return result(401,"unauthorized");}
  const workerEnv={HOOPCHECK_PRIVATE_CHAT_PUSH_WORKER_ENABLED:"true",HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS:"2",
   HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF:ref,NEXT_PUBLIC_SUPABASE_URL:env.SUPABASE_URL,
   SUPABASE_SERVICE_ROLE_KEY:env.SUPABASE_SERVICE_ROLE_KEY,HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN:env.HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN};
  try{
   // Receipt reconciliation remains available after send consent is disabled.
   if(mode!=="send")await runBatch({env:{...workerEnv,HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS:"1"},mode:"receipt",createClient});
   if(mode!=="receipt"){
    const sent=await runBatch({env:workerEnv,mode:"send",createClient});
    if(sent.outcome==="uncertain")return result(502,"uncertain");
   }
   return result(200,"completed");
  }catch{return result(503,"worker_unavailable");}
 };
}
