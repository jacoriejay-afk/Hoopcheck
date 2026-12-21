import {protectedDirectMuxOperations} from "./protected-direct-mux-operations.mjs";
const fail=()=>Error("Protected direct upload held or requires reconciliation");
const scopeValid=(l,p)=>l?.state==="claimed"&&l.source_kind==="direct_draft"&&l.post_id===p.reel&&l.owner_id===p.owner&&
 l.draft_id===p.draft&&l.fence===p.fence&&l.source_id===p.objectId&&l.storage_version===p.version&&
 l.source_bytes===2207&&l.approved_sha256===p.digest;
/** Operator-only. Use the existing reviewed worker and independently verified
 * canonical read/decode, under a single exact owner-approved GitHub run.
 * This takes over a confirmed pre-provider claim; it cannot create a new
 * claim after an uncertain upload, nor can it moderate or publish. */
export function runProtectedExistingDirectUpload({worker,pin,assertCurrent,serviceRpc,claimLaunch,provider,download,inspectVideoBytes}={}){
 if(!pin||![worker,assertCurrent,serviceRpc,claimLaunch,download,inspectVideoBytes].every(x=>typeof x==="function"))throw fail();
 const p=Object.freeze({...pin});
 const active=()=>{if(assertCurrent()!==true)throw fail();};
 const ops=protectedDirectMuxOperations({reel:p.reel,fence:p.fence,digest:p.digest,testEnvironment:"imgi34",serviceRpc,claimLaunch,provider,assertCurrent});
 const client=Object.freeze({async rpc(name,args){
  active();
  if(!args||args.p_post!==p.reel)throw fail();
  if(name==="read_reviewed_reel_work"&&Object.keys(args).length===1){
   const v=await serviceRpc("read_reviewed_direct_reel_work",{p_reel:p.reel});active();return v;
  }
  if(name!=="advance_reviewed_reel_work"||Object.keys(args).length!==6||args.p_fence!==p.fence)throw fail();
  const {p_post,...rest}=args;const exact=Object.freeze({p_reel:p_post,...rest});
  if(exact.p_next==="creating")return ops.advanceCreating(exact);
  const edge=exact.p_expected+"->"+exact.p_next;
  if(!["creating->issued","issued->transferring","transferring->transferred"].includes(edge))throw fail();
  const v=await serviceRpc("advance_reviewed_direct_reel_work",exact);active();return v;
 }});
 return worker({client,postId:p.reel,provider:ops.provider,resume:true,assertCurrent:active,
  maxDurationMs:10000,silentTestOnly:true,
  validateLease(row){active();if(!scopeValid(row,p))throw fail();return {...row,content_type:"video/mp4"};},
  async download(row){active();if(!scopeValid(row,p))throw fail();const content=await download(row);active();return content;},
  inspect:inspectVideoBytes});
}
