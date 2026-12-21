import test from "node:test";
import assert from "node:assert/strict";
import {rehearseDirectReelStorage} from "./rehearse-direct-reel-storage.mjs";
import {isolatedProjectOrigin,isolatedProjectRef} from "../lib/server/isolated-worker-project.mjs";
const owner="a5b654a0-58a8-4b73-a002-800ff012ba44",outsider="86f13236-c527-4590-aced-2b2f6a9d8063",
 draft="d0a7306f-34aa-498d-b1a2-08178f310e91",id="2f7beccd-4498-4ab8-830a-37ad1e4a2ad5",
 fence="3f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const key="e30."+Buffer.from(JSON.stringify({ref:isolatedProjectRef,role:"service_role"})).toString("base64url")+".synthetic";
const env={NEXT_PUBLIC_SUPABASE_URL:isolatedProjectOrigin,HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF:isolatedProjectRef,
 SUPABASE_SERVICE_ROLE_KEY:key,HOOPCHECK_ISOLATED_PUBLISHABLE_KEY:"sb_publishable_synthetic",
 HOOPREELS_ISOLATED_STORAGE_REHEARSAL_APPROVED:"true",
 HOOPREELS_ISOLATED_STORAGE_TEST_OWNER:owner,HOOPREELS_ISOLATED_STORAGE_TEST_OUTSIDER:outsider,
 HOOPREELS_ISOLATED_STORAGE_TEST_DRAFT:draft,HOOPREELS_ISOLATED_STORAGE_TEST_OWNER_TOKEN:"one.two.owner",
 HOOPREELS_ISOLATED_STORAGE_TEST_OUTSIDER_TOKEN:"one.two.outsider"};
const bucket="hoopreels-private-drafts",name=owner+"/"+draft+".mp4",version="version-1",timestamp="2026-12-20T12:30:15.123456Z";
function fixture({rejectUpload=false,bucketVersion="ENABLED"}={}){
 let clip,object=false,locked=false,retainedPlan=false;
 const calls=[];
 const fetcher=async(url,opt)=>{
  assert.equal(url.origin,isolatedProjectOrigin);
  const last=url.pathname;
  if(last===`/storage/v1/bucket/${bucket}`)return Response.json({id:bucket,public:false,versioningStatus:bucketVersion});
  if(last.includes("/object/list-v2/")){
   assert.deepEqual(JSON.parse(opt.body),{prefix:name,exactMatch:true,noncurrentVersions:"include",deleteMarkers:"include",limit:2,with_delimiter:false});
   return Response.json({hasNext:false,folders:[],objects:object?[{key:name,id,version,archived_at:null,is_delete_marker:false,updated_at:timestamp}]:[]});
  }
  if(last.includes("/object/info/")){
   assert.equal(url.searchParams.get("versionId"),version);
   return Response.json({name,id,version,size:clip.length,updatedAt:timestamp,bucketId:bucket,contentType:"video/mp4",isDeleteMarker:false});
  }
  if(opt.method==="DELETE"){
   assert.equal(locked,true);
   assert.deepEqual(JSON.parse(opt.body),{prefixes:[{path:name,versionId:version}]});
   assert.equal(opt.headers.apikey,key);
   object=false;calls.push("delete_exact");
   return Response.json([{id,version,name,bucket_id:bucket}]);
  }
  if(opt.method==="GET"){
   if(url.searchParams.get("versionId")===version)return new Response(clip,{headers:{"Content-Type":"video/mp4"}});
   return new Response(null,{status:403});
  }
  assert.equal(opt.method,"POST");assert.equal(last,`/storage/v1/object/${bucket}/${name}`);
  assert.equal(opt.headers["x-upsert"],"false");
  if(opt.headers.Authorization!=="Bearer one.two.owner")return new Response(null,{status:403});
  clip=opt.body;object=true;calls.push("upload_once");
  return new Response(null,{status:rejectUpload?500:201});
 };
 const createClient=(_origin,secret,settings)=>{
  const who=settings.global?.headers?.Authorization==="Bearer one.two.owner"?owner:outsider;
  return {auth:{getUser:async()=>({data:{user:{id:who}}})},rpc:async(method,args)=>{
   calls.push(method);
   if(method==="my_direct_reel_draft"){
    if(who!==owner)return {error:{code:"42501"}};
    return {data:{id:draft,state:args.p_action==="reserve"?"awaiting_upload":"staged_private"}};
   }
   if(method==="withdraw_my_direct_reel_draft"){locked=true;return {data:true};}
   if(method==="consent_my_direct_reel_processing"){
    if(who!==owner||args.p_processing!==true)return {data:false};
    assert.equal(object,true);return {data:true};
   }
   assert.equal(secret,key);
   if(method==="record_inspected_direct_reel_subject"){
    assert.equal(object,true);assert.equal(locked,false);
    assert.equal(args.p_draft,draft);assert.equal(args.p_owner,owner);assert.equal(args.p_storage,id);
    assert.equal(args.p_version,version);assert.equal(args.p_updated,timestamp);
    assert.equal(args.p_audio,false);assert.match(args.p_sha,/^[0-9a-f]{64}$/);
    return {data:fence};
   }
   if(method==="plan_direct_reel_raw_cleanup"){
    retainedPlan=true;
    return {data:{owner,draft,path:name,storage_id:id,version,updated_at:timestamp,fence}};
   }
   assert.equal(method,"confirm_direct_reel_raw_cleanup");
   assert.equal(object,false);assert.equal(retainedPlan,true);assert.equal(args.p_fence,fence);
   return {data:true};
  }};
 };
 return {options:{env,fetcher,createClient},calls,isPresent:()=>object};
}
test("isolated-only preflight, signed storage and consent, withdrawal and pinned deletion",async()=>{
 const f=fixture();
 const go=mode=>rehearseDirectReelStorage({...f.options,mode});
 assert.equal(await go("preflight"),"private_bucket_exact_listing_ready");
 assert.equal(await go("stage"),"exact_private_upload_and_consent_verified");
 assert.equal(await go("attest"),"exact_synthetic_subject_attested");
 await assert.rejects(rehearseDirectReelStorage({...f.options,mode:"attest",makeClip:async()=>Buffer.of(1,2,3)}));
 assert.equal(f.calls.filter(v=>v==="record_inspected_direct_reel_subject").length,1);
 await assert.rejects(go("stage"));
 assert.equal(f.calls.filter(v=>v==="upload_once").length,1);
 assert.equal(await go("withdraw"),"withdrawn_wait_for_storage_quarantine");
 assert.equal(await go("cleanup"),"cleaned");
 assert.equal(f.isPresent(),false);
});
test("ambiguous write withdraws without replay; fixture and deletion remain exact",async()=>{
 const f=fixture({rejectUpload:true});
 await assert.rejects(rehearseDirectReelStorage({...f.options,mode:"stage"}));
 assert.equal(f.calls.filter(v=>v==="upload_once").length,1);
 assert.ok(f.calls.includes("withdraw_my_direct_reel_draft"));
 assert.equal(await rehearseDirectReelStorage({...f.options,mode:"cleanup"}),"cleaned");
});
test("wrong hosted target or absent signed approval contacts nothing",async()=>{
 const make=overrides=>rehearseDirectReelStorage({mode:"preflight",env:{...env,...overrides},fetcher:()=>assert.fail("Invalid target must remain offline")});
 await assert.rejects(make({NEXT_PUBLIC_SUPABASE_URL:"https://example.org"}));
 await assert.rejects(make({HOOPREELS_ISOLATED_STORAGE_REHEARSAL_APPROVED:"false"}));
});

test("no upload while bucket object versioning is disabled or suspended",async()=>{
 for(const bucketVersion of ["DISABLED","SUSPENDED"]){
  const f=fixture({bucketVersion});
  await assert.rejects(rehearseDirectReelStorage({...f.options,mode:"stage"}));
  await assert.rejects(rehearseDirectReelStorage({...f.options,mode:"preflight"}));
  assert.deepEqual(f.calls,[]);
 }
});
