// Review-only existing HoopCheck Test protected-runner boundary. No ambient
// credential, Edge handler, external requests, default runner, or deploy.
export const ghIssuer="https://token.actions.githubusercontent.com";
export const ghAudience="urn:hoopcheck:build32:mux-acceptance";
export const ghRepository="jacoriejay-afk/Hoopcheck";
export const ghEnvironment="hoopcheck-mux-smoke";
export const ghRef="refs/heads/ops/hoopreels-mux-smoke-20261215";
export const ghWorkflow=".github/workflows/reviewed-reel-isolated-worker.yml";
export const isolatedOrigin="https://oibsppyngtbfaitlxlvl.supabase.co";
const sha=/^[a-f0-9]{40}$/,number=/^[1-9][0-9]{0,19}$/,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const signedSubject="repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:"+ghEnvironment;
export function approvedMuxRecoveryRunner(claims,pin,now){
 if(!pin||pin.origin!==isolatedOrigin||!sha.test(pin.workflowSha??"")||!number.test(pin.runId??"")||!uuid.test(pin.fixtureId??"")||
    !Number.isSafeInteger(now)||!Number.isSafeInteger(pin.expiresAt)||now>=pin.expiresAt||
    !claims||typeof claims!=="object"||Array.isArray(claims)||claims.iss!==ghIssuer||
    claims.aud!==ghAudience||claims.sub!==signedSubject||claims.repository!==ghRepository||
    claims.repository_id!=="1398296057"||claims.repository_owner_id!=="336123767"||
    claims.environment!==ghEnvironment||claims.ref!==ghRef||claims.ref_type!=="branch"||
    claims.event_name!=="workflow_dispatch"||claims.runner_environment!=="github-hosted"||
    claims.workflow_ref!==ghRepository+"/"+ghWorkflow+"@"+ghRef||
    claims.workflow_sha!==pin.workflowSha||claims.sha!==pin.workflowSha||
    claims.run_id!==pin.runId||claims.run_attempt!=="1"||
    !Number.isSafeInteger(claims.iat)||claims.iat<now-120||claims.iat>now+5||
    !Number.isSafeInteger(claims.nbf)||claims.nbf>now+5||
    !Number.isSafeInteger(claims.exp)||claims.exp<=now||claims.exp-claims.iat>600)return false;
 return true;
}
const reply=(status,data)=>new Response(JSON.stringify(data),{
 status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}
});
async function readBody(request,limit){
 if(request.headers.get("content-type")!=="application/json")throw Error();
 const length=request.headers.get("content-length");
 if(length!==null&&(!/^[0-9]{1,6}$/.test(length)||Number(length)>limit))throw Error();
 const reader=request.body?.getReader();
 if(!reader)throw Error();
 const decoder=new TextDecoder("utf-8",{fatal:true});let body="",size=0;
 try {
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
   if(size>limit)throw Error();body+=decoder.decode(value,{stream:true});}
  return JSON.parse(body+decoder.decode());
 }finally{await reader.cancel().catch(()=>{});}
}
// The composition must supply an established verifier which checks RS256
// against GitHub's fixed JWKS before giving a claim object to this boundary.
// The operation router is separately DB-fenced and can return fixed codes only.
export function createRecoveryOnlyBridge({verifyGitHubJwt,lookupPin,dispatch,now}={}){
 if([verifyGitHubJwt,lookupPin,dispatch,now].some(v=>typeof v!=="function"))throw Error("Missing protected fixture prerequisites");
 return async request=>{
  try{
   if(request.method!=="POST")return reply(405,{state:"not_available"});
   const auth=request.headers.get("authorization");
   if(!auth||auth.length>10000||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth))return reply(401,{state:"not_available"});
   const claims=await verifyGitHubJwt(auth.slice(7),{issuer:ghIssuer,audience:ghAudience,algorithms:["RS256"]});
   if(claims?.repository_id!=="1398296057"||claims?.sub!==signedSubject||claims?.environment!==ghEnvironment||claims?.ref!==ghRef)
    return reply(403,{state:"not_available"});
   const pin=await lookupPin();
   if(!approvedMuxRecoveryRunner(claims,pin,now()))return reply(403,{state:"not_available"});
   const body=await readBody(request,8192);
   if(!body||typeof body!=="object"||Array.isArray(body))return reply(400,{state:"not_available"});
   const state=await dispatch({runId:pin.runId,fixtureId:pin.fixtureId,origin:isolatedOrigin},body,claims,pin);
   if(!["protected_recovery_scope_verified","held","denied","provider_cleanup_verified","launch_committed"].includes(state))
    return reply(403,{state:"not_available"});
   return reply(200,{state});
  }catch{return reply(403,{state:"not_available"});}
 };
}

