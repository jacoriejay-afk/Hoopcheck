// Review-only boundary for a future bounded service worker. Deliberately no
// credentials, scheduling, network, Mux, Catalog, Feed, or path-delete code.
import {sameStorageTimestamp} from "./direct-reel-versioned-storage.mjs";
const RAW_BUCKET="hoopreels-private-drafts";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function valid(plan,owner,draft){
 if(!plan||plan.owner!==owner||plan.draft!==draft||!UUID.test(plan.fence??"")||plan.path!==owner+"/"+draft+".mp4")return false;
 if(plan.storage_id===null)return plan.version===null&&plan.updated_at===null;
 return UUID.test(plan.storage_id??"")&&typeof plan.version==="string"&&plan.version.length>0&&plan.version.length<=256
   &&typeof plan.updated_at==="string"&&Number.isFinite(Date.parse(plan.updated_at));
}
const exact=(v,p)=>v?.state==="present"&&v.id===p.storage_id&&v.version===p.version&&sameStorageTimestamp(v.updated_at,p.updated_at);
// Adapter must prove all versions/delete markers on this exact path; a HEAD
// 404 or SQL metadata absence alone is insufficient. Unsupported adapters stay off.
export async function cleanupDirectReelRaw({owner,draft,db,storage}){
 if(!UUID.test(owner??"")||!UUID.test(draft??"")||storage?.exactVersions!==true)return "held";
 const plan=await db.plan(owner,draft);
 if(!valid(plan,owner,draft))return "held";
 const key={bucket:RAW_BUCKET,path:plan.path};
 const seen=await storage.inspectExactPath(key);
 if(seen?.state!=="absent_confirmed"){
  if(plan.storage_id===null||!exact(seen,plan))return "held";
  // This MUST target exactly one physical version (no remove([path]) fallback).
  await storage.removeExactVersion({...key,id:plan.storage_id,versionId:plan.version,updatedAt:plan.updated_at});
  if((await storage.inspectExactPath(key))?.state!=="absent_confirmed")return "held";
 }
 return (await db.confirm(owner,draft,plan.fence))===true?"cleaned":"held";
}
