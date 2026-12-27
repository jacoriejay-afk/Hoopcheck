// Default-dark server-to-server Step 6 only; original key stays in Vercel.
import {createClient} from "@supabase/supabase-js";
import {deletionSteps,revokeDeletionAppleAuthorizations,type DeletionLease} from "../../../../lib/server/account-deletion-orchestrator";
import {revokeAppleAuthorization} from "../../../../lib/server/apple-sign-in-authorization";
import {serverConfig,verifyAppleStep6,readStep6Body,step6Hash,POLICY,PROJECT,handleAppleStep6ProductionReadiness} from "../../../../lib/server/apple-step6-machine.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
export async function POST(request:Request){
 // Separate read-only readiness gate cannot route into revocation or claim.
 if(process.env.ACCOUNT_DELETION_APPLE_READINESS_ENABLED==="true")return handleAppleStep6ProductionReadiness(request,process.env);
 try{
 const cfg=serverConfig(process.env),auth=await verifyAppleStep6(request,process.env);
 if(!cfg||!auth||request.signal.aborted)return reply({error:"held"},403);
 const binding=process.env.SUPABASE_SERVICE_ROLE_KEY!;
 const body=await readStep6Body(request,auth,cfg,binding);if(!body)return reply({error:"held"},403);
 const origin="https://"+PROJECT+".supabase.co";
 const admin=createClient(origin,binding,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>{
 const u=new URL(typeof input==="string"||input instanceof URL?input:input.url);
 if(u.origin!==origin||u.username||u.password||u.hash||u.search||!["/rest/v1/rpc/account_deletion_apple_step6_transport","/rest/v1/rpc/assert_account_deletion_worker","/rest/v1/rpc/verify_approved_deletion_account_frozen","/rest/v1/rpc/list_account_deletion_apple_revocations","/rest/v1/rpc/ack_account_deletion_apple_revocation"].includes(u.pathname))throw Error("held");
 if(request.signal.aborted||Date.now()>=auth.expires)throw Error("held");
 return fetch(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.any([request.signal,AbortSignal.timeout(15000),...(init?.signal?[init.signal]:[])])});
 }}});
 const current=()=>{const s=serverConfig(process.env);if(!s||s.revision!==cfg.revision||s.deployment!==cfg.deployment||s.deploymentId!==cfg.deploymentId||s.effects!==cfg.effects||process.env.SUPABASE_SERVICE_ROLE_KEY!==binding||request.signal.aborted||Date.now()>=auth.expires)throw Error("held");};
 const rpcTrue=async(name:string,args:Record<string,unknown>)=>{current();const r=await admin.rpc(name,args);if(r.error||r.data!==true)throw Error("held");current();};
 if(body.action==="preflight"){
 await rpcTrue("account_deletion_apple_step6_transport",{p_request:null,p_owner:null,p_fence:null,p_policy:null,p_hash:null,p_action:"ready"});
 return reply({ready:true});
 }
 const lease:DeletionLease=Object.freeze({requestId:body.requestId,ownerId:body.ownerId,fence:body.fence,policyVersion:POLICY,completed:Object.freeze(deletionSteps.slice(0,5))});
 const args={p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence};
 const proof={...args,p_policy:lease.policyVersion,p_hash:step6Hash(auth.token,body)};
 const guard=async()=>{await rpcTrue("assert_account_deletion_worker",args);await rpcTrue("verify_approved_deletion_account_frozen",{...args,p_policy:lease.policyVersion});await rpcTrue("assert_account_deletion_worker",args);};
 await guard();
 await rpcTrue("account_deletion_apple_step6_transport",{...proof,p_action:"consume"});
 await guard();
 const result=await revokeDeletionAppleAuthorizations(admin,lease,(encrypted,owner,subject)=>{
 current();
 return revokeAppleAuthorization(encrypted,owner,subject,process.env.APPLE_AUTHORIZATION_VAULT_KEY!,{teamId:process.env.APPLE_SIGN_IN_TEAM_ID!,keyId:process.env.APPLE_SIGN_IN_KEY_ID!,privateKey:process.env.APPLE_SIGN_IN_PRIVATE_KEY!});
 },guard);
 await guard();
 await rpcTrue("account_deletion_apple_step6_transport",{...proof,p_action:"verify"});
 return reply({confirmed:result.confirmed,receipt:result.receipt});
 }catch{return reply({error:"held"},403);}
}
