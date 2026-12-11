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
