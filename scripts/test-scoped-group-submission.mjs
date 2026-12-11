import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {requestScopedSubmission,validSubmissionText} from "../lib/team-hq/scoped-group-submission.mjs";
const userId="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",clubId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",groupId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",requestId="cccccccc-cccc-4ccc-8ccc-cccccccccccc",submissionId="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const membership={directory:"women",clubId,groupId,userId,member:true};
const receipt={directory:"women",clubId,groupId,userId,requestId,submissionId,kind:"post",status:"pending",parentPostId:null};
const run=(changes={})=>requestScopedSubmission({enabled:true,membership,kind:"post",requestId,body:"Test post",getSession:async()=>({userId,token:"fixture"}),rpc:async()=>({data:receipt,error:null}),...changes});
test("strict submission receipt and identical request ID for retries",async()=>{
 const rpc=async(name,args,token)=>{assert.equal(name,"fan_group_scoped_submit_text");assert.equal(token,"fixture");assert.deepEqual(args,{p_directory:"women",p_club:clubId,p_group:groupId,p_kind:"post",p_parent:null,p_request:requestId,p_body:"Test post"});return {data:receipt,error:null};};
 assert.deepEqual(await run({rpc}),receipt);assert.deepEqual(await run({rpc}),receipt);
});
test("comment submission binds exact parent; reject wrong scope, owner, request and published receipt",async()=>{
 assert.deepEqual(await run({kind:"comment",parentPostId:other,rpc:async(name,args)=>{assert.equal(args.p_parent,other);return {data:{...receipt,kind:"comment",parentPostId:other},error:null};}}),{...receipt,kind:"comment",parentPostId:other});
 for(const change of [{directory:"men"},{groupId:other},{userId:other},{requestId:other},{status:"published"},{parentPostId:other},{extra:true}])await assert.rejects(run({rpc:async()=>({data:{...receipt,...change},error:null})}));
});
test("disabled, invalid text, no membership and invalid parent never send",async()=>{
 let calls=0;for(const change of [{enabled:false},{membership:{...membership,member:false}},{body:" "},{body:"line\nbreak"},{body:"x".repeat(2001)},{kind:"comment"},{parentPostId:other}])await assert.rejects(run({...change,rpc:async()=>{calls++;return {data:receipt,error:null};}}));assert.equal(calls,0);assert.equal(validSubmissionText("A good post"),true);
});
test("same-owner rotation allowed, owner change or cancelled response rejected",async()=>{
 let c=0;await run({getSession:async()=>({userId,token:"token"+(++c)})});c=0;await assert.rejects(run({getSession:async()=>({userId:++c===1?userId:other,token:"fixture"})}));
 const controller=new AbortController();await assert.rejects(run({signal:controller.signal,rpc:async()=>{controller.abort();return {data:receipt,error:null};}}));
});
test("web and native composer have separate opt-in gates, pending wording, stable retry identity and cancellation",()=>{
 for(const [base,env] of [["components","NEXT_PUBLIC"],["apps/mobile/components","EXPO_PUBLIC"]]){
  const read=name=>readFileSync(new URL("../"+base+"/"+name+".tsx",import.meta.url),"utf8");
  const composer=read("ScopedFanGroupComposer"),history=read("ScopedFanGroupHistory");
  assert.ok(composer.includes("process.env."+env+"_FAN_GROUP_SCOPED_SUBMISSION_ACCEPTED"));
  assert.ok(composer.includes("Submitted for review. Not published."));
  assert.ok(composer.includes("requestId:item.id"));assert.ok(composer.includes("pending.current?.abort()"));assert.ok(history.includes('key={postId??"posts"} membership={membership} postId={postId}'));
 }
});

test("composer retry state is render-safe while request identity stays in the event-only ref",()=>{
 for(const base of ["components","apps/mobile/components"]){
  const source=readFileSync(new URL("../"+base+"/ScopedFanGroupComposer.tsx",import.meta.url),"utf8");
  assert.ok(source.includes("[retryLocked,setRetryLocked]=useState(false)"));
  assert.ok(source.includes("attempt.current=item;setRetryLocked(true)"));
  assert.ok(source.includes("attempt.current=null;setRetryLocked(false)"));
  assert.ok(!source.slice(source.indexOf(" return <")).includes("attempt.current"));
  assert.ok(source.includes("retryLocked?\"Retry submission\""));
 }
});
