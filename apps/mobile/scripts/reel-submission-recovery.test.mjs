import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {requestReelSubmissions} from "../src/native/reelSubmissions.ts";
const owner="11111111-1111-4111-8111-111111111111",postId="22222222-2222-4222-8222-222222222222",other="33333333-3333-4333-8333-333333333333";
const row=(state, id=postId)=>({post_id:id,caption:"My video",created_at:"2026-12-06T00:00:00Z",state});
const submit={action:"submit",postId,consent:true},withdraw={action:"withdraw",postId};
function fixture({failure="network",readback,change,readFailure=false,anonymous=false}={}){
 const controller=new AbortController(),calls=[];
 let token="fixture",uid=owner,state="eligible";
 const client={auth:{getSession:async()=>({data:{session:{user:{id:uid},access_token:token}},error:null}),getUser:async()=>({data:{user:{id:owner,is_anonymous:anonymous}},error:null})},rpc(name,args){
  assert.equal(name,"reel_submission_execute");calls.push(args);
  return {setHeader(k,v){assert.equal(k,"Authorization");assert.equal(v,"Bearer fixture");return this;},async abortSignal(signal){
   assert.equal(signal,controller.signal);
   if(args.p_action==="list"||args.p_action==="get"){
    if(readFailure)return {error:{code:"42501"},status:403,data:null};
    if(change==="during-readback")token="replacement";
    return {error:null,status:200,data:readback??[row(state)]};
   }
   if(failure!=="denied"&&failure!=="not-committed")state=args.p_action==="submit"?"pending_review":"withdrawn";
   if(change==="session")token="replacement";
   if(change==="owner")uid=other;
   if(change==="abort")controller.abort();
   if(failure==="throw")throw new TypeError("connection lost");
   if(failure==="throw-denied")throw Object.assign(new Error("Permission denied"),{code:"42501"});
   if(failure==="network"||failure==="not-committed")return {error:{code:"",message:"Failed to fetch"},status:0,data:null};
   if(failure==="denied")return {error:{code:"42501"},status:403,data:null};
   if(failure==="bad-ack")return {error:null,status:200,data:{post_id:other,state}};
   return {error:null,status:200,data:{post_id:postId,state}};
  }};
 }};
 return {calls,run:op=>requestReelSubmissions(client,owner,op,controller.signal,true)};
}
const actions=f=>f.calls.map(c=>c.p_action);
test("lost submit acknowledgment recovers committed state without duplicate submission",async()=>{
 const f=fixture();assert.deepEqual(await f.run(submit),[row("pending_review")]);assert.deepEqual(actions(f),["submit","list"]);
});
test("lost withdrawal acknowledgment recovers withdrawn state with no repeated mutation",async()=>{
 const f=fixture({failure:"throw"});assert.deepEqual(await f.run(withdraw),[row("withdrawn")]);assert.deepEqual(actions(f),["withdraw","list"]);
});
test("a lost request which never committed cannot report success",async()=>{
 const f=fixture({failure:"not-committed"});await assert.rejects(f.run(submit));assert.deepEqual(actions(f),["submit","list"]);
});
test("a definitive permission rejection cannot become successful via readback",async()=>{
 const f=fixture({failure:"denied",readback:[row("pending_review")]});await assert.rejects(f.run(submit));assert.deepEqual(actions(f),["submit"]);
});
test("a thrown definitive permission error also cannot become successful via readback",async()=>{
 const f=fixture({failure:"throw-denied",readback:[row("pending_review")]});await assert.rejects(f.run(submit));assert.deepEqual(actions(f),["submit"]);
});
test("foreign or malformed mutation receipts remain hard failures",async()=>{
 const f=fixture({failure:"bad-ack",readback:[row("pending_review")]});await assert.rejects(f.run(submit));assert.deepEqual(actions(f),["submit"]);
});
for(const change of ["session","owner","abort"]){
 test(`lost acknowledgment with ${change} cannot reconcile using stale credentials`,async()=>{
  const f=fixture({change});await assert.rejects(f.run(submit));assert.deepEqual(actions(f),["submit"]);
 });
}
test("a session replaced during readback cannot return private rows",async()=>{
 const f=fixture({change:"during-readback"});await assert.rejects(f.run(submit));assert.deepEqual(actions(f),["submit","list"]);
});
test("recovery read denied, wrong post, duplicate or wrong state never confirms",async()=>{
 for(const options of [{readFailure:true},{readback:[row("pending_review",other)]},{readback:[row("pending_review"),row("pending_review")]},{readback:[row("withdrawn")]},{readback:[]}]){
  const f=fixture(options);await assert.rejects(f.run(submit));assert.deepEqual(actions(f),["submit","list"]);
 }
});
test("anonymous identities never send a Reel mutation",async()=>{
 const f=fixture({anonymous:true});await assert.rejects(f.run(submit));assert.deepEqual(actions(f),[]);
});
test("web uses same uncertain-ack recovery, checks scope before readback, and never retries writes",()=>{
 const web=readFileSync(new URL("../../../app/reel-submissions/ReelWorkspace.tsx",import.meta.url),"utf8");
 assert.match(web,/const \{uncertain,ack\}=await reelMutationAcknowledgement\(\(\)=>call\(action,post\)\)/);
 assert.match(web,/if\(!post\|\|!uncertain&&!confirmReelSubmissionReceipt\(ack,post,/);
 assert.match(web,/catch\(error\)\{\s*await bounded\(\(\)=>assertCurrentScope\(scope!\)\);if\(c.signal.aborted\|\|pending.current!==c\)throw Error\(\)/);
 assert.match(web,/if\(r.error\)\{if\(mutation&&r.status===0\)throw new ReelMutationTransportUncertain\(\);throw Error\(\);\}/);
 assert.match(web,/const list=target\?parseExactReelSource\(await call\("get",target\),target\):parse\(await call\("list"\)\)/);
 assert.equal((web.match(/call\(action,post\)/g)||[]).length,1);
});

test("targeted recovery reads exactly the selected video, never the general list",async()=>{
 for(const [operation,state] of [[submit,"pending_review"],[withdraw,"withdrawn"]]){
  const f=fixture();assert.deepEqual(await f.run({...operation,targeted:true}),[row(state)]);assert.deepEqual(actions(f),[operation.action,"get"]);assert.equal(f.calls[1].p_post,postId);
 }
 const bad=fixture({readback:[row("pending_review",other)]});await assert.rejects(bad.run({...submit,targeted:true}));assert.deepEqual(actions(bad),["submit","get"]);
});

test("legacy Reel links retain the exact post and route to Creator Studio without a second workspace",()=>{
 const native=readFileSync(new URL("../app/account/reel-submissions.tsx",import.meta.url),"utf8");
 const studio=readFileSync(new URL("../app/account/creator-studio.tsx",import.meta.url),"utf8");
 const web=readFileSync(new URL("../../../app/reel-submissions/page.tsx",import.meta.url),"utf8");
 assert.match(native,/reelSourceHint\(post\)/);
 assert.match(native,/pathname:"\/account\/creator-studio",params:\{section:"reels",[\s\S]*?post:target/);
 assert.match(studio,/useLocalSearchParams<\{section\?:string\}>\(\)/);
 assert.match(studio,/params\.section==="reels"\?"reels":"studio"/);
 assert.match(studio,/const canManageReels=\(nativeReelSubmissionsEnabled&&\(player\|\|\(active&&!offline&&creatorReelOwner===account\.user\.id\)\)\)\|\|\s*\(active&&!offline&&player&&pilotReelOwner===account\.user\.id\)/);
 assert.match(studio,/lazy\(async \(\) => \(\{ default: \(await import\("\.\/reel-submissions"\)\)\.ReelSubmissions \}\)\)/);
 assert.match(studio,/canManageReels&&section==="reels"\?<View[^>]*backgroundColor:t\.background[^>]*>[\s\S]*?<Suspense [\s\S]*?<ReelSubmissions creatorOwner=\{creatorReelOwner\} pilotOwner=\{pilotReelOwner\}\/><\/Suspense>/);
 assert.equal((studio.match(/<ReelSubmissions creatorOwner=\{creatorReelOwner\} pilotOwner=\{pilotReelOwner\}\/>/g)||[]).length,1);
 assert.match(native,/target=reelSourceHint\(params\.post\)/);
 assert.match(native,/account&&active&&!offline&&\(pilot\|\|\(nativeReelSubmissionsEnabled&&\(account\.user\.accountType==="player"\|\|account\.user\.id===creatorOwner\)\)\)\?<Panel[\s\S]*?selected=\{target\}/);
 assert.match(web,/redirect\("\/creator-studio\?section=reels"\+/);
 assert.match(web,/reelSourceHint\(\(await searchParams\)\.post\)/);
 assert.doesNotMatch(web,/<ReelWorkspace/);
});
