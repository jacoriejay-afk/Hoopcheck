import test from "node:test";
import assert from "node:assert/strict";
import {parseReviewedReels,confirmedReelDecision,allowedReelReview,requestReviewedReels} from "../src/native/reviewedReels.ts";
const owner="11111111-1111-4111-8111-111111111111";
const row={post_id:"22222222-2222-4222-8222-222222222222",fence:"33333333-3333-4333-8333-333333333333",source_sha256:"a".repeat(64),asset_id:"fixtureAsset",decision:"pending",revoked:false};
const marks={visual:true,audio:true,rights:true};
function fixture({role=true,changed=false,readback={...row,decision:"approved"},ack={post_id:row.post_id,decision:"approved"}}={}){
 const calls=[];let reads=0;const c=new AbortController();
 const client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:changed&&++reads>=3?"changed":"fixture"}},error:null}),getUser:async()=>({data:{user:{id:owner,email_confirmed_at:"2026-12-01"}},error:null})},rpc(name,args){calls.push({name,args});return {setHeader(k,v){assert.equal(v,"Bearer fixture");return this;},abortSignal(){return Promise.resolve({error:null,data:name==="is_current_user_admin_or_moderator"?role:args.p_action==="queue"?[readback]:ack});}};}};
 return {calls,run:(action="approve",r=row,m=marks,enabled=true)=>requestReviewedReels(client,owner,action,c.signal,enabled,r,m)};
}
test("review requires complete independent checks, exact source and persisted receipt",async()=>{
 assert.equal(allowedReelReview("approve",row,{...marks,audio:false}),false);
 const f=fixture();assert.equal((await f.run())[0].decision,"approved");
 assert.deepEqual(f.calls.filter(x=>x.name==="review_reel_submission").map(x=>x.args.p_action),["approve","queue"]);
 for(const readback of [{...row,decision:"approved",asset_id:"anotherAsset"},{...row,decision:"approved",fence:owner},{...row,decision:"pending"}]){
  const g=fixture({readback});await assert.rejects(g.run());assert.equal(g.calls.filter(x=>x.args?.p_action==="approve").length,1);
 }
});
test("held, nonstaff, incomplete checks and changed session deny review without retry",async()=>{
 for(const [f,enabled,m] of [[fixture({role:false}),true,marks],[fixture(),false,marks],[fixture(),true,{...marks,rights:false}]]){
  await assert.rejects(f.run("approve",row,m,enabled));assert.equal(f.calls.filter(x=>x.name==="review_reel_submission").length,0);
 }
 const f=fixture({changed:true});await assert.rejects(f.run());assert.ok(f.calls.filter(x=>x.args?.p_action==="approve").length<=1);
});
test("review receipts reject foreign fields, inconsistent states and mismatched source",()=>{
 assert.throws(()=>parseReviewedReels([{...row,playback_id:"private"}]));
 assert.throws(()=>parseReviewedReels([row,row]));
 assert.throws(()=>parseReviewedReels([{...row,revoked:true}]));
 assert.equal(confirmedReelDecision("revoke",{...row,decision:"approved"},{post_id:row.post_id,decision:"revoked"},[{...row,decision:"approved",revoked:true}]),true);
 assert.equal(confirmedReelDecision("approve",row,{post_id:row.post_id,decision:"approved",extra:true},[{...row,decision:"approved"}]),false);
});
