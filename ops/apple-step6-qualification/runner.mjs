// Existing protected isolated job only. No global claim, checkpoint, actual provider, or key output.
import {APPLE_STEP6_HEADER,APPLE_STEP6_PATH} from "../../lib/server/apple-step6-machine-header.mjs";
import {PROJECT,POLICY,exact,validPermit,validOrigin,validDeployment,workerToken,workerTokenStillValid,keyProof,testServiceRoleKey,qualificationHash,qualificationClaimArgs,qualificationClaimRpc,rpcTrue,qualificationResult} from "./oidc.mjs";
const bad=()=>{throw Error("Apple Step6 qualification held");};
// Fixed stage codes only; the existing generic exception remains unchanged.
const runnerDiagnostic=code=>console.warn("Apple Step6 qualification diagnostic: "+code);
export async function qualifyOnce(env,fetchImpl=fetch,report=runnerDiagnostic){
 let stage="runner_context";
 try{
 const p={revision:env.ACCOUNT_DELETION_APPLE_QUALIFICATION_REVISION,runId:env.ACCOUNT_DELETION_APPLE_QUALIFICATION_RUN_ID,requestId:env.ACCOUNT_DELETION_APPLE_QUALIFICATION_REQUEST,ownerId:env.ACCOUNT_DELETION_APPLE_QUALIFICATION_OWNER,fence:env.ACCOUNT_DELETION_APPLE_QUALIFICATION_FENCE,target:env.ACCOUNT_DELETION_APPLE_QUALIFICATION_TARGET};
 const origin=env.ACCOUNT_DELETION_APPLE_QUALIFICATION_ORIGIN,deploymentId=env.ACCOUNT_DELETION_APPLE_QUALIFICATION_DEPLOYMENT_ID,key=env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY;
 if(env.ACCOUNT_DELETION_APPLE_QUALIFICATION_ENABLED!=="true"||env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF!==PROJECT||env.NEXT_PUBLIC_SUPABASE_URL!=="https://"+PROJECT+".supabase.co"||!validPermit(p)||!validOrigin(origin)||!validDeployment(deploymentId)||!testServiceRoleKey(env.NEXT_PUBLIC_SUPABASE_URL,env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF,key))bad();
 stage="runner_oidc";
 const token=await workerToken(env,p,origin,fetchImpl),b={action:"qualify",requestId:p.requestId,ownerId:p.ownerId,fence:p.fence,policyVersion:POLICY};
 const context=Object.freeze({...p,origin,deploymentId});
 const current=()=>{if(key!==env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY||!testServiceRoleKey(env.NEXT_PUBLIC_SUPABASE_URL,env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF,key)||!workerTokenStillValid(token,p,origin))bad();};
 const signedBody=action=>{current();const phase={...b,action};return {...phase,keyProof:keyProof(key,token,phase,context)};};
 const send=async(action)=>{
 const url=origin+APPLE_STEP6_PATH;
 const res=await fetchImpl(url,{method:"POST",headers:{[APPLE_STEP6_HEADER]:token,"x-vercel-trusted-oidc-idp-token":token,"Content-Type":"application/json"},body:JSON.stringify(signedBody(action)),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(60000)});
 if(res.url!==url)bad();return qualificationResult(res);};
 stage="runner_preflight";
 const ready=await send("qualification-preflight");if(!exact(ready,["ready","deploymentId"])||ready.ready!==true||ready.deploymentId!==deploymentId)bad();
 const qualifiedBody=signedBody("qualify"),claimArgs=qualificationClaimArgs(token,qualifiedBody,context);
 const args={p_request:b.requestId,p_owner:b.ownerId,p_fence:b.fence,p_policy:b.policyVersion,p_hash:qualificationHash(token,qualifiedBody,context)};
 stage="runner_claim_and_reserve";
 current();await qualificationClaimRpc(key,claimArgs,"claim_and_reserve",fetchImpl);current();
 stage="runner_qualify";
 const result=await send("qualify");if(!exact(result,["qualified","receipt","deploymentId"])||result.qualified!==true||result.receipt!=="isolated_apple_step6_transport_only"||result.deploymentId!==deploymentId)bad();
 stage="runner_verify";
 current();await rpcTrue(key,args,"verify",fetchImpl);current();
 return {qualified:true,receipt:"isolated_apple_step6_transport_only"};
 }catch(error){try{report(stage);}catch{/* log failure is non-authoritative */}throw error;}
}
