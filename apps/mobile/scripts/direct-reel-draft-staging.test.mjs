import {test} from "node:test";
import assert from "node:assert/strict";
import {stagePrivateReelDraftIsolated} from "../src/native/directReelDraftStaging.ts";

const origin="https://oibsppyngtbfaitlxlvl.supabase.co";
const owner="0f7beccd-4498-4ab8-830a-37ad1e4a2ad5", id="1f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const receipt={id,state:"staged_private"};
function fixture(patch={}){
 const events=[],controller=new AbortController();
 const s={owner,token:"test-session",active:true,already:false,...patch};
 const client={
  auth:{
   url:origin+"/auth/v1",
   async getSession(){return {data:{session:{user:{id:s.owner},access_token:s.token}},error:null};},
   async getUser(t){assert.equal(t,s.token);return {data:{user:{id:s.owner,email_confirmed_at:"fixture-confirmed"}},error:null};},
  },
  rpc(name,body){
   assert.equal(name,"my_direct_reel_draft");
   assert.equal(body.p_draft,id);
   events.push(body.p_action);
   return {
    setHeader(header,value){assert.equal(header,"Authorization");assert.equal(value,"Bearer test-session");return this;},
    async abortSignal(signal){
     assert.equal(signal,controller.signal);
     if(body.p_action==="reserve"){
      assert.deepEqual(body,{p_action:"reserve",p_draft:id,p_bytes:1213,p_ms:3481,p_rights:true});
      if(s.onReserve)s.onReserve();
      return {data:s.badReservation??(s.already?receipt:{id,state:"awaiting_upload"}),error:null};
     }
     assert.deepEqual(body,{p_action:"confirm",p_draft:id,p_rights:false});
     return {data:s.badConfirmation??receipt,error:null};
    },
   };
  },
 };
 const options={origin,apiKey:"sb_publishable_FixtureLocalOnly",owner,clip:{id,uri:"file:///documents/hoopcam/source.mp4",size:1213,durationMs:3481,contentType:"video/mp4"},rights:true,enabled:true,signal:controller.signal,current:()=>s.active};
 async function upload(spec){
  events.push("upload");
  assert.equal(spec.url,origin+"/storage/v1/object/hoopreels-private-drafts/"+owner+"/"+id+".mp4");
  assert.equal(spec.uri,options.clip.uri);
  assert.equal(spec.signal,controller.signal);
  assert.deepEqual(spec.headers,{apikey:"sb_publishable_FixtureLocalOnly",Authorization:"Bearer test-session","Content-Type":"video/mp4","x-upsert":"false","Cache-Control":"no-store"});
  if(s.onUpload)return s.onUpload();
  return {status:200};
 }
 return{events,client,options,controller,s,run:()=>stagePrivateReelDraftIsolated(client,options,upload)};
}
test("exact local draft reserves and confirms private storage without any Feed or provider request",async()=>{
 const f=fixture();assert.deepEqual(await f.run(),receipt);
 assert.deepEqual(f.events,["reserve","upload","confirm"]);
});
test("an existing receipt, duplicate path or lost receipt never re-uploads in the same operation",async()=>{
 const existing=fixture({already:true});assert.deepEqual(await existing.run(),receipt);
 assert.deepEqual(existing.events,["reserve"]);
 for(const onUpload of [()=>({status:409}),()=>{throw new TypeError("Lost response");}]){
  const f=fixture({onUpload});assert.deepEqual(await f.run(),receipt);
  assert.deepEqual(f.events,["reserve","upload","confirm"]);
 }
});
test("disabled, absent consent, external clip, wrong project and denied account stop before RPC",async()=>{
 for(const edit of [
  f=>{f.options.enabled=false;},
  f=>{f.options.rights=false;},
  f=>{f.options.apiKey="sb_secret_FixtureLocalOnly";},
  f=>{f.options.clip.uri="https://hoopcheck.online/video.mp4";},
  f=>{f.options.origin="https://hoopcheck.online";},
  f=>{f.client.auth.url="https://hoopcheck.online";},
  f=>{f.s.owner="aa7beccd-4498-4ab8-830a-37ad1e4a2ad5";},
 ]){
  const f=fixture();edit(f);await assert.rejects(f.run());assert.deepEqual(f.events,[]);
 }
});
test("stale session, aborted route, malformed responses and definite upload errors cannot pass",async()=>{
 const changed=fixture();changed.s.onReserve=()=>{changed.s.token="rotated";};
 await assert.rejects(changed.run());assert.deepEqual(changed.events,["reserve"]);
 const exited=fixture();exited.s.onUpload=()=>{exited.controller.abort();return {status:200};};
 await assert.rejects(exited.run());assert.deepEqual(exited.events,["reserve","upload"]);
 const spoof=fixture({badReservation:{...receipt,url:"https://example.com"}});
 await assert.rejects(spoof.run());assert.deepEqual(spoof.events,["reserve"]);
 const foreign=fixture({badConfirmation:{...receipt,id:"aa7beccd-4498-4ab8-830a-37ad1e4a2ad5"}});
 await assert.rejects(foreign.run());assert.deepEqual(foreign.events,["reserve","upload","confirm"]);
 const denied=fixture({onUpload:()=>({status:403})});
 await assert.rejects(denied.run());assert.deepEqual(denied.events,["reserve","upload"]);
});
