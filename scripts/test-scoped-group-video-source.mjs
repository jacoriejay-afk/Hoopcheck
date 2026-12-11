import {test} from "node:test";
import assert from "node:assert/strict";
import {issueScopedVideoSource} from "../lib/server/scoped-group-video-source.mjs";
const actorId="11111111-1111-4111-8111-111111111111",clubId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",groupId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",requestId="cccccccc-cccc-4ccc-8ccc-cccccccccccc",submissionId="dddddddd-dddd-4ddd-8ddd-dddddddddddd",mediaId="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",sha256="a".repeat(64);
const scope={directory:"women",clubId,groupId},path=["women",groupId,actorId,submissionId,mediaId+".mp4"].join("/");
const v={...scope,userId:actorId,requestId,submissionId,mediaId,status:"reserved",attemptState:"reserved",byteCount:1000,sha256};
function fixture({receipt=v,deny=null,wrongPath=false,publicBucket=false}={}){
 const calls=[];
 const admin={storage:{getBucket:async()=>({data:{id:"fan-group-scoped-videos",public:publicBucket,file_size_limit:52428800,allowed_mime_types:["video/mp4"]},error:null}),from:name=>({createSignedUploadUrl:async(p,o)=>{calls.push("sign");assert.equal(name,"fan-group-scoped-videos");assert.equal(p,path);assert.deepEqual(o,{upsert:false});return {data:{path:wrongPath?"foreign":p,token:"opaque"},error:null};}})},rpc:async(name,args)=>{calls.push(args.p_action);return {data:true,error:null};}};
 const caller={rpc:async(name,args)=>{calls.push(name==="fan_group_scoped_submit_video"?"reserve":args.p_state);return {data:name==="fan_group_scoped_submit_video"?receipt:args.p_state!==deny,error:null};}};
 return {calls,input:{admin,caller,actorId,scope,requestId,caption:"Video caption",byteCount:1000,sha256,env:{HOOPCHECK_SCOPED_VIDEO_UPLOAD_ACCEPTED:"true",HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED:"true"}}};
}
test("exact one-shot source authorization, no provider URL or publication",async()=>{const f=fixture(),r=await issueScopedVideoSource(f.input);assert.equal(r.path,path);assert.equal(r.sha256,sha256);assert.equal(r.status,"upload_authorized");assert.equal(r.published,false);assert.equal("url" in r,false);assert.deepEqual(f.calls,["reserve","unissued","begin","issuing","sign","issuing","issued","issued"]);});
test("wrong scope, digest, state, public bucket or revoked proof fail closed",async()=>{for(const options of [{receipt:{...v,groupId:clubId}},{receipt:{...v,sha256:"b".repeat(64)}},{receipt:{...v,attemptState:"issued"}},{deny:"issued"},{wrongPath:true},{publicBucket:true}])await assert.rejects(issueScopedVideoSource(fixture(options).input));const f=fixture();await assert.rejects(issueScopedVideoSource({...f.input,env:{}}));assert.deepEqual(f.calls,[]);});

test("clients transfer only a receipt bound to exact bytes, account and group", async () => {
  const { submitScopedGroupVideo } = await import("../lib/team-hq/scoped-group-video.mjs");
  const f = fixture();
  const { scope, actorId: userId, requestId, sha256 } = f.input;
  const grant = await issueScopedVideoSource(f.input);
  const membership = {...scope, userId, member:true};
  let uploads = 0;
  const input = {
    membership, requestId, sha256, caption:"Clip", bytes:new ArrayBuffer(grant.byteCount), origin:"https://hoopcheck.online",
    getSession:async()=>({userId,token:"caller"}), signal:new AbortController().signal,
    request:async url=>({url,status:201,redirected:false,json:async()=>({ok:true,...grant})}),
    upload:async(bucket,path,token,bytes)=>{
      uploads++;
      assert.equal(bucket,grant.bucket);
      assert.equal(path,grant.path);
      assert.equal(token,grant.token);
      assert.equal(bytes.byteLength,grant.byteCount);
      return {path};
    }
  };
  assert.equal(await submitScopedGroupVideo(input),grant.submissionId);
  for (const change of [{path:"different"}, {published:true}, {sha256:"b".repeat(64)}]) {
    await assert.rejects(submitScopedGroupVideo({...input,request:async url=>({url,status:201,json:async()=>({ok:true,...grant,...change})})}));
  }
  let reads=0;
  await assert.rejects(submitScopedGroupVideo({...input,getSession:async()=>({userId,token:++reads===1?"caller":"replacement"})}));
  assert.equal(uploads,1);
});

test("clients can discard only the exact authenticated unconfirmed attempt", async () => {
 const {discardScopedGroupVideo}=await import("../lib/team-hq/scoped-group-video.mjs");
 const {scope,actorId:userId}=fixture().input;
 const receipt={...scope,userId,requestId,ok:true,status:"discarded"};
 const input={
  membership:{...scope,userId,member:true},origin:"https://hoopcheck.online",requestId,
  caption:"Clip",byteCount:1000,sha256,signal:new AbortController().signal,
  getSession:async()=>({userId,token:"caller"}),
 };
 let sends=0;
 async function request(url,options){
  sends++;
  assert.equal(options.method,"DELETE");
  assert.deepEqual(JSON.parse(options.body),{...scope,requestId,caption:"Clip",byteCount:1000,sha256});
  return {url,status:200,redirected:false,json:async()=>receipt};
 }
 await discardScopedGroupVideo({...input,request});
 await assert.rejects(discardScopedGroupVideo({...input,request:async url=>({url,status:409})}));
 await assert.rejects(discardScopedGroupVideo({...input,request:async url=>({url,status:200,json:async()=>({...receipt,userId:clubId})})}));
 let reads=0;
 await assert.rejects(discardScopedGroupVideo({...input,request,getSession:async()=>({userId,token:++reads===1?"caller":"replacement"})}));
 assert.equal(sends,2);
});

test("playback requires its own activation and rechecks the exact proof after bytes are read",async()=>{
 const {readScopedGroupVideo,scopedVideoPlaybackEnabled}=await import("../lib/server/scoped-group-video-playback.mjs");
 const {scope:s}=fixture().input;
 const scope={...s,submissionId,mode:"review"};
 const receipt={...scope,userId:actorId,mediaId,authorId:clubId,byteCount:1000,sha256};
 assert.equal(scopedVideoPlaybackEnabled({HOOPCHECK_SCOPED_VIDEO_PROVIDER_ACCEPTED:"true"}),false);
 assert.equal(scopedVideoPlaybackEnabled({HOOPCHECK_SCOPED_VIDEO_PROVIDER_ACCEPTED:"true",HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED:"true",HOOPCHECK_SCOPED_VIDEO_PLAYBACK_ACCEPTED:"true"}),true);
 for(const kind of ["valid","revoked","different","partial","aborted"]){
  const c=new AbortController();
  let proofs=0,reads=0;
  const check=readScopedGroupVideo({scope,viewerId:actorId,signal:c.signal,
   proof:async()=>{proofs++;if(proofs===1)return receipt;if(kind==="revoked")return null;if(kind==="different")return {...receipt,sha256:"b".repeat(64)};return receipt;},
   download:async()=>{reads++;if(kind==="aborted")c.abort();return new Uint8Array(kind==="partial"?999:1000);}
  });
  if(kind==="valid")assert.equal((await check).byteLength,1000);else await assert.rejects(check);
  assert.equal(reads,1);
 }
});

test("group video worker entry never resolves a provider while held or pointed at a different project",async()=>{
 const {run}=await import("./run-scoped-group-video-worker.mjs");
 const origin="https://abcdefghijklmnopqrst.supabase.co";
 const env={SUPABASE_URL:origin,HOOPCHECK_APPROVED_GROUP_VIDEO_PROJECT_URL:origin,SUPABASE_SERVICE_ROLE_KEY:"fixture",
  HOOPCHECK_SCOPED_VIDEO_WORKER_ENABLED:"true",HOOPCHECK_SCOPED_VIDEO_PROVIDER_ACCEPTED:"true",HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED:"true"};
 let calls=0;
 const createClient=()=>{calls++;return {storage:{getBucket:async id=>({data:{id,public:false},error:null})}};};
 const options={mode:"source",mediaId,createClient,source:async input=>{assert.equal(input.mediaId,mediaId);return "transferred";}};
 assert.equal(await run({...options,env:{}}),"held");
 await assert.rejects(run({...options,env:{...env,SUPABASE_URL:"https://other.supabase.co"}}));
 assert.equal(calls,0);
 assert.equal(await run({...options,env}),"transferred");
 assert.equal(calls,1);
});
