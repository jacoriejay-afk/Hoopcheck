// Qualification handler only. Actual server exports are assembled in standalone artifact.
import {randomBytes,generateKeyPairSync} from "node:crypto";
import {encryptAppleToken,revokeAppleAuthorization} from "../../lib/server/apple-sign-in-authorization.ts";
import {serverConfig,verifyQualification,readQualificationBody,scopedBody,qualificationHash,keyProof,matchesKeyProof,rpcTrue,qualificationClaimArgs,qualificationClaimRpc} from "./oidc.mjs";
const response=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
const bad=()=>{throw Error("Apple Step6 qualification held");};
export async function syntheticSameKey(){
 const bytes=randomBytes(32),other=randomBytes(32),key=bytes.toString("base64"),wrong=other.toString("base64");
 const owner="synthetic-qualification-owner",subject="synthetic-qualification-subject",secret="hoopcheck-synthetic-qualification-only";
 const ec=generateKeyPairSync("ec",{namedCurve:"prime256v1"}),config={teamId:"TEST000001",keyId:"TEST000002",privateKey:ec.privateKey.export({type:"pkcs8",format:"pem"}).toString()};
 let calls=0;
 const fake=async(url,init)=>{if(url!=="https://appleid.apple.com/auth/revoke"||init.method!=="POST"||init.redirect!=="error"||init.body.get("token")!==secret||init.body.get("token_type_hint")!=="refresh_token")bad();calls++;return new Response(null,{status:200});};
 try{
 const envelope=encryptAppleToken(secret,owner,subject,key);
 let denied=false;try{await revokeAppleAuthorization(envelope,owner,subject,wrong,config,fake);}catch{denied=true;}
 if(!denied||calls!==0)bad();
 await revokeAppleAuthorization(envelope,owner,subject,key,config,fake);
 if(calls!==1)bad();
 return true;
 }finally{bytes.fill(0);other.fill(0);}
}
export async function handleQualification(request,env,permit,fetchImpl=fetch){
 try{
 const cfg=serverConfig(env,permit),auth=await verifyQualification(request,env,permit,fetchImpl);
 if(!cfg||!auth||request.signal.aborted)return response({error:"held"},403);
 const b=await readQualificationBody(request);if(!scopedBody(b,cfg))return response({error:"held"},403);
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(!matchesKeyProof(key,auth.token,b,cfg))return response({error:"held"},403);
 const current=()=>{const s=serverConfig(env,permit);if(!s||s.origin!==cfg.origin||s.deploymentId!==cfg.deploymentId||key!==env.SUPABASE_SERVICE_ROLE_KEY||!matchesKeyProof(env.SUPABASE_SERVICE_ROLE_KEY,auth.token,b,s)||request.signal.aborted||Date.now()>=auth.expires)bad();};
 const call=async(args,action)=>{current();await rpcTrue(key,args,action,fetchImpl);current();};
 if(b.action==="qualification-preflight"){
 // Prove exact installed transport readiness, operator permit and genuine
 // naturally expired prep fence in one read-only JIT ready RPC.
 // The matching Test key derives the distinct qualify phase proof; no key/proof output.
 const phase={...b,action:"qualify"};const qualifiedBody={...phase,keyProof:keyProof(key,auth.token,phase,cfg)};
 current();await qualificationClaimRpc(key,qualificationClaimArgs(auth.token,qualifiedBody,cfg),"ready",fetchImpl);current();
 return response({ready:true,deploymentId:cfg.deploymentId});
 }
 const args={p_request:b.requestId,p_owner:b.ownerId,p_fence:b.fence,p_policy:b.policyVersion,p_hash:qualificationHash(auth.token,b,cfg)};
 // Existing SQL internally proves exact live Step6, five real prior receipts,
 // frozen account/no sessions. Consume one token; verify only boolean empty vault.
 // No list, ACK, checkpoint, provider call, general claim, or real deletion.
 await call(args,"consume");await call(args,"verify");
 if(await syntheticSameKey()!==true)bad();
 current();await call(args,"verify");
 return response({qualified:true,receipt:"isolated_apple_step6_transport_only",deploymentId:cfg.deploymentId});
 }catch{return response({error:"held"},403);}
}
