import {createHash} from "node:crypto";
import {oneDirectMuxLaunchInRun} from "./permit-connection.mjs";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{64}$/;
const invalid=()=>Error("Protected Reel launch is held or requires reconciliation");
const standardError=()=>({data:null,error:invalid()});
/** Install only in the reviewed protected ops runner. The normal worker does
 * not get a permit connector from an environment flag or any client request.
 * Protected GitHub OIDC, exact run pins, cost caps and durable spent state are
 * verified by the existing trusted broker and database policies. */
export function protectedDirectMuxOperations({reel,fence,digest,testEnvironment,serviceRpc,claimLaunch,provider,assertCurrent}={}){
 if(!UUID.test(reel??"")||!UUID.test(fence??"")||!SHA.test(digest??"")||
    testEnvironment!=="imgi34"||![serviceRpc,claimLaunch,assertCurrent,provider?.create,provider?.transfer].every(x=>typeof x==="function"))throw invalid();
 const assertAnswer=out=>out?.error==null&&out?.data===true;
 const scope=()=>{if(assertCurrent()!==true)throw invalid();};
 const gate=oneDirectMuxLaunchInRun({reel,fence,sha256:digest,
  async bindExact(r,f){
   scope();const bound=await serviceRpc("bind_direct_reel_mux_test_environment",{p_reel:r,p_fence:f,p_project:testEnvironment});
   scope();return assertAnswer(bound);
  },
  async claimLaunch(args){
   scope();const claim=await claimLaunch(Object.freeze({...args}));scope();return claim;
  },
  async advanceCreating(r,f,sha){
   scope();
   const rcp=await serviceRpc("advance_reviewed_direct_reel_work",{p_reel:r,p_fence:f,p_expected:"claimed",p_next:"creating",p_value:sha,p_extra:null});
   scope();return assertAnswer(rcp);
  }
 });
 let grant=null, transferred=false;
 const guardedProvider=Object.freeze({
  ...provider,
  async create(subject){
   scope();
   if(!gate.takeProviderCreate(subject))throw invalid();
   const result=await provider.create(subject);
   scope();
   if(!result||typeof result.uploadId!=="string"||!result.uploadId||typeof result.url!=="string"||!result.url)throw invalid();
   grant=result;
   return grant;
  },
  async transfer(candidate,bytes,mime){
   scope();
   if(transferred||!grant||candidate!==grant||!Buffer.isBuffer(bytes)||bytes.length!==2207||createHash("sha256").update(bytes).digest("hex")!==digest||mime!=="video/mp4")throw invalid();
   transferred=true;
   const acknowledged=await provider.transfer(candidate,bytes,mime);
   scope();
   return acknowledged===true;
  }
 });
 return Object.freeze({
  provider:guardedProvider,
  async advanceCreating(args){
   if(!args||Object.keys(args).length!==6||args.p_reel!==reel||args.p_fence!==fence||
    args.p_expected!=="claimed"||args.p_next!=="creating"||args.p_value!==digest||args.p_extra!==null)return standardError();
   try{scope();return await gate.enterCreating({reel,fence,sha256:digest})?{data:true,error:null}:standardError();}catch{return standardError();}
  }
 });
}
