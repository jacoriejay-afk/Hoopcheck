// Explicit operator-only cleanup. No automatic retries or public route.
import {boundedJson} from "./mux-ingest.mjs";
const id=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{8,120}$/.test(v);
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const fail=()=>Error("Reel cleanup requires reconciliation");
export function createReelCleanupProvider({env=process.env,fetcher=fetch}={}){
 if(env.HOOPREELS_PROVIDER_CLEANUP_ENABLED!=="true"||env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true")throw fail();
 const token=env.MUX_TOKEN_ID,secret=env.MUX_TOKEN_SECRET;
 if(typeof token!=="string"||typeof secret!=="string"||!token||!secret||token.length>512||secret.length>512||/[\s:]/.test(token)||/\s/.test(secret))throw fail();
 const authorization="Basic "+Buffer.from(token+":"+secret).toString("base64");
 const request=(path,method="GET")=>fetcher("https://api.mux.com"+path,{method,headers:{Authorization:authorization,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
 const decode=async r=>{try{const v=await boundedJson(r);if(!v?.data||typeof v.data!=="object")throw fail();return v.data;}catch{throw fail();}};
 const read=async(path,method)=>decode(await request(path,method));
 const discard=async r=>{await r.body?.cancel().catch(()=>{});};
 const absent=async r=>{
  if(r.redirected||r.status!==404){await discard(r);return false;}
  await discard(r);return true;
 };
 const matches=(u,j)=>u.id===j.upload_id&&u.new_asset_settings?.passthrough==="hc-reel:"+j.post_id&&(u.test===undefined||u.test===false)&&(u.new_asset_settings.test===undefined||u.new_asset_settings.test===false);
 const enabled=()=>env.HOOPREELS_PROVIDER_CLEANUP_ENABLED==="true"&&env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED==="true"&&env.MUX_TOKEN_ID===token&&env.MUX_TOKEN_SECRET===secret;
 return {async remove(j,assertCurrent=async()=>{}){
  const boundary=async()=>{if(!enabled())throw fail();await assertCurrent();if(!enabled())throw fail();};
  await boundary();
  if(!uuid(j?.post_id)||!id(j.upload_id)||j.asset_id!==null&&!id(j.asset_id))throw fail();
  const path="/video/v1/uploads/"+j.upload_id,u=await read(path);
  if(!matches(u,j))throw fail();
  if(j.asset_id===null){
   if(["cancelled","timed_out"].includes(u.status)&&u.asset_id==null){await boundary();return true;}
   if(u.status!=="waiting"||u.asset_id!=null)throw fail();
   await boundary();
   const cancelled=await read(path+"/cancel","PUT");
   if(!matches(cancelled,j)||cancelled.status!=="cancelled"||cancelled.asset_id!=null)throw fail();
   await boundary();
   const verified=await read(path);
   if(!matches(verified,j)||verified.status!=="cancelled"||verified.asset_id!=null)throw fail();
   await boundary();return true;
  }
  if(u.status!=="asset_created"||u.asset_id!==j.asset_id)throw fail();
  await boundary();
  const assetPath="/video/v1/assets/"+j.asset_id, response=await request(assetPath);
  // A retry after a lost acknowledgement can safely accept 404 only after
  // the existing individual upload proved the exact asset and owner contract.
  if(!response.redirected&&response.status===404){await discard(response);await boundary();return true;}
  const a=await decode(response);
  if(a.id!==j.asset_id||a.passthrough!=="hc-reel:"+j.post_id||(a.test!==undefined&&a.test!==false))throw fail();
  await boundary();
  const removed=await request(assetPath,"DELETE");
  try{if(removed.redirected||![204,404].includes(removed.status))throw fail();}finally{await discard(removed);}
  await boundary();
  if(!await absent(await request(assetPath)))throw fail();
  await boundary();return true;
 }};
}
export async function runReelCleanup({client,postId,provider,assertCurrent=async()=>{}}){
 if(!uuid(postId))throw fail();
 await assertCurrent();
 const claim=await client.rpc("claim_reel_provider_cleanup",{p_post:postId});
 if(claim.error)throw fail();
 if(claim.data===null)return "held";
 const j=claim.data;
 if(j?.post_id!==postId||!uuid(j.fence)||!id(j.upload_id)||j.asset_id!==null&&!id(j.asset_id)||!["withdrawn","source_removed","rejected","revoked","flagged"].includes(j.reason))throw fail();
 await assertCurrent();
 if(await provider.remove(j,assertCurrent)!==true)throw fail();
 await assertCurrent();
 const ack=await client.rpc("confirm_reel_provider_cleanup",{p_post:postId,p_fence:j.fence});
 if(ack.error||ack.data!==true)throw fail();
 return "confirmed";
}
