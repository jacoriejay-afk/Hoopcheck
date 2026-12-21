import {protectedHostedReelCoordinator} from "./protected-hosted-reel-coordinator.mjs";
import {runProtectedExistingDirectUpload} from "./protected-direct-upload-driver.mjs";
import {Buffer} from "node:buffer";
const proofSha="1ab07d24dcfd776c23afe8ee4c5da43d9bf5177e572dccfe4dcd58e68258e78f";
const hold=()=>Error("Protected Test upload held; do not retry unknown result");
/** Worker-only composition, not an auto-run entrypoint. The calling hosted
 * workflow must independently prove exact reviewed environment, atomic
 * preflight, spend cap and verified provider, HLS and cleanup adapters. */
export async function protectedHostedUploadWiring({
 reel,approvedRunId,assertCurrent,freshGithubOidc,request,worker,inspectVideoBytes,verifiedMuxTestProvider,claimLaunch
}={}){
 if(!verifiedMuxTestProvider||verifiedMuxTestProvider.environment!=="imgi34"||
    verifiedMuxTestProvider.isTestOnly!==true||typeof assertCurrent!=="function"||assertCurrent()!==true||
    typeof worker!=="function"||typeof inspectVideoBytes!=="function"||typeof claimLaunch!=="function")throw hold();
 const c=protectedHostedReelCoordinator({reel,approvedRunId,assertCurrent,freshGithubOidc,request});
 const ready=await c.prepare();
 const f=await c.readFixture();
 if(!f.binding||f.binding.approvedSha!==proofSha||f.binding.reel!==ready.reel||f.binding.fence!==ready.fence||
    f.binding.holder!==approvedRunId||assertCurrent()!==true)throw hold();
 const [owner,draft]=f.binding.path.slice(0,-4).split("/");
 const pin=Object.freeze({reel,owner,draft,fence:ready.fence,objectId:f.binding.objectId,version:f.binding.version,digest:proofSha});
 const lease=Object.freeze({
  source_kind:"direct_draft",post_id:reel,owner_id:owner,draft_id:draft,fence:ready.fence,
  state:"claimed",source_id:pin.objectId,storage_version:pin.version,storage_updated_at:f.binding.updatedAt,
  source_bytes:f.binding.size,approved_sha256:proofSha,source_reference:f.binding.bucket+"/"+f.binding.path
 });
 let read=false;
 return runProtectedExistingDirectUpload({worker,pin,assertCurrent,claimLaunch,provider:verifiedMuxTestProvider.provider,inspectVideoBytes,
  download:async existing=>{
   if(!Object.keys(lease).every(k=>existing[k]===lease[k])||assertCurrent()!==true)throw hold();
   return Buffer.from(f.bytes);
  },
  async serviceRpc(name,args){
   if(assertCurrent()!==true||!args||args.p_reel!==pin.reel)throw hold();
   if(name==="read_reviewed_direct_reel_work"&&!read&&Object.keys(args).length===1){read=true;return {data:lease,error:null};}
   // prepare() already claimed and bound atomically. The exact witnessed
   // private read, then the native broker, independently recheck binding.
   if(name==="bind_direct_reel_mux_test_environment"&&Object.keys(args).length===3&&
      args.p_fence===pin.fence&&args.p_project==="imgi34")return {data:true,error:null};
   if(name!=="advance_reviewed_direct_reel_work"||Object.keys(args).length!==6||args.p_fence!==pin.fence)throw hold();
   const yes=await c.advance(args.p_expected,args.p_next,args.p_value,args.p_extra);
   if(yes!==true)throw hold();
   return {data:true,error:null};
  }
 });
}
