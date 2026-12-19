import {test} from "node:test";
import assert from "node:assert/strict";
import {parseReelSubmissions,requestReelSubmissions} from "../src/native/reelSubmissions.ts";
const owner="11111111-1111-4111-8111-111111111111",postId="22222222-2222-4222-8222-222222222222";
const row={post_id:postId,caption:"Video",created_at:"2026-12-06T00:00:00Z",state:"pending_review"};
function fixture({state="pending_review",changed=false,wrong=false}={}){
 const calls=[],controller=new AbortController();let reads=0;
 const client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:changed&&++reads>=3?"changed":"fixture"}},error:null}),getUser:async token=>({data:{user:{id:owner}},error:token!=="fixture"})},rpc(name,args){assert.equal(name,"reel_submission_execute");calls.push(args);return {setHeader(k,v){assert.equal(k,"Authorization");assert.equal(v,"Bearer fixture");return this;},abortSignal(s){assert.equal(s,controller.signal);return Promise.resolve({data:args.p_action==="list"?[{...row,state}]:{post_id:wrong?owner:postId,state},error:null});}};}};
 return {client,controller,calls,run:op=>requestReelSubmissions(client,owner,op,controller.signal,true)};
}
test("owner projections reject raw media references and duplicate posts",()=>{
 assert.deepEqual(parseReelSubmissions([row]),[row]);
 assert.throws(()=>parseReelSubmissions([{...row,source_reference:"private"}]));
 assert.throws(()=>parseReelSubmissions([row,row]));
});
test("submission and withdrawal are confirmed by the same caller's exact readback",async()=>{
 for(const [action,state] of [["submit","pending_review"],["withdraw","withdrawn"]]){
  const f=fixture({state});const op=action==="submit"?{action,postId,consent:true}:{action,postId};
  assert.deepEqual(await f.run(op),[{...row,state}]);
  assert.deepEqual(f.calls,[{p_action:action,p_post:postId,p_consent:action==="submit"},{p_action:"list",p_post:null,p_consent:false}]);
 }
});
test("held, missing consent, foreign acknowledgment or changed session fail without retry",async()=>{
 const f=fixture();await assert.rejects(requestReelSubmissions(f.client,owner,{action:"list"},f.controller.signal,false));
 await assert.rejects(f.run({action:"submit",postId,consent:false}));assert.equal(f.calls.length,0);
 for(const g of [fixture({changed:true}),fixture({wrong:true})]){await assert.rejects(g.run({action:"submit",postId,consent:true}));assert.equal(g.calls.length,1);}
});

test("shared receipts reject duplicate case variants and unexpected acknowledgment fields",async()=>{
 const {confirmReelSubmissionReceipt}=await import("../src/native/reelSubmissionReceipts.ts");
 const a={...row,post_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"};
 assert.throws(()=>parseReelSubmissions([a,{...a,post_id:a.post_id.toUpperCase()}]));
 assert.equal(confirmReelSubmissionReceipt({post_id:postId,state:"pending_review"},postId,"pending_review"),true);
 assert.equal(confirmReelSubmissionReceipt({post_id:postId,state:"pending_review",source_reference:"private"},postId,"pending_review"),false);
 assert.equal(confirmReelSubmissionReceipt([{post_id:postId,state:"pending_review"}],postId,"pending_review"),false);
});
test("web and native submissions use shared exact receipts and bounded operations",async()=>{
 const {readFileSync}=await import("node:fs");
 const web=readFileSync(new URL("../../../app/reel-submissions/ReelWorkspace.tsx",import.meta.url),"utf8");
 assert.match(web,/reelSubmissionReceipts/);
 assert.match(web,/confirmReelSubmissionReceipt\(ack,post,/);
 assert.match(web,/bounded\(\(\)=>supabase.rpc/);
 assert.match(web,/bounded\(\(\)=>verified\(\)\)/);
});

test("owner Reel progress exposes lifecycle without provider identifiers or claiming live playback",async()=>{
 const {reelProgressLabel}=await import("../src/native/reelSubmissionReceipts.ts");
 for(const progress of ["awaiting_review","processing","moderating","human_review","approved_held","publication_eligible","rejected","revoked","unavailable"]){
  const received=parseReelSubmissions([{...row,progress}])[0];
  assert.equal(received.progress,progress);assert.ok(reelProgressLabel(received));
 }
 assert.match(reelProgressLabel({...row,progress:"approved_held"}),/on hold/);
 assert.match(reelProgressLabel({...row,progress:"publication_eligible"}),/subject to availability/);
 assert.throws(()=>parseReelSubmissions([{...row,progress:"published"}]));
 assert.throws(()=>parseReelSubmissions([{...row,progress:"withdrawn"}]));
 assert.throws(()=>parseReelSubmissions([{...row,progress:"processing",asset_id:"private"}]));
 assert.throws(()=>parseReelSubmissions([{...row,progress:"processing",state:"withdrawn"}]));
 assert.equal(reelProgressLabel(parseReelSubmissions([{...row,state:"withdrawn",progress:"withdrawn"}])[0]),"Withdrawn");
 assert.equal(reelProgressLabel(parseReelSubmissions([row])[0]),"Awaiting source review");
});

test("native owner pilot checks current signed grant before touching a Reel",async()=>{
 for(const allowed of [false,true]){
  const calls=[],controller=new AbortController();
  const client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:"fixture"}}}),getUser:async()=>({data:{user:{id:owner}}})},rpc(name){calls.push(name);return {setHeader(k,v){assert.equal(k,"Authorization");assert.equal(v,"Bearer fixture");return this;},abortSignal(s){assert.equal(s,controller.signal);return Promise.resolve({data:name==="my_reel_pilot_enabled"?allowed:[row],error:null});}};}};
  const run=()=>requestReelSubmissions(client,owner,{action:"list"},controller.signal,true,true);
  if(allowed){assert.deepEqual(await run(),[row]);assert.deepEqual(calls,["my_reel_pilot_enabled","reel_submission_execute"]);}
  else{await assert.rejects(run());assert.deepEqual(calls,["my_reel_pilot_enabled"]);}
 }
});
