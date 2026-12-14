import {test} from "node:test";
import assert from "node:assert/strict";
import {requestScopedMembership,scopedMembershipAuthTransition} from "../lib/team-hq/scoped-group-membership.mjs";
const clubId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",groupId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",userId="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const scope={clubId,directory:"women"},receipt={...scope,groupId,userId,member:true};
const run=(changes={})=>requestScopedMembership({enabled:true,scope,userId,operation:{action:"join",groupId},getSession:async()=>({userId,token:"fixture"}),rpc:async()=>({data:receipt,error:null}),...changes});
test("scope, caller and independent group identity must match; no fallback",async()=>{
 let calls=0;
 assert.deepEqual(await run({rpc:async(name,args,token)=>{calls++;assert.equal(name,"fan_group_scoped_self_mutate");assert.deepEqual(args,{p_directory:"women",p_club:clubId,p_group:groupId,p_action:"join"});assert.equal(token,"fixture");return {data:receipt,error:null};}}),receipt);
 for(const data of [{...receipt,directory:"men"},{...receipt,groupId:other},{...receipt,userId:other},{...receipt,member:false},{...receipt,extra:true}])await assert.rejects(run({rpc:async()=>({data,error:null})}));
 await assert.rejects(run({enabled:false,rpc:async()=>{calls++;throw Error("unexpected")}}));
 await assert.rejects(run({operation:{action:"remove_member",groupId},rpc:async()=>{calls++;throw Error("unexpected")}}));
 assert.equal(calls,1);
});
test("summary and leave validate exact receipt; rotating token accepted only for same user",async()=>{
 let sessions=0;
 const getSession=async()=>({userId,token:"token"+(++sessions)});
 assert.deepEqual(await run({operation:{action:"summary"},getSession,rpc:async(name,args)=>{assert.equal(name,"fan_group_scoped_self_summary");assert.deepEqual(args,{p_directory:"women",p_club:clubId});return {data:receipt,error:null}}}),receipt);
 assert.deepEqual(await run({operation:{action:"leave",groupId},rpc:async()=>({data:{...receipt,member:false},error:null})}),{...receipt,member:false});
 sessions=0;await assert.rejects(run({getSession:async()=>({userId:++sessions===1?userId:other,token:"fixture"})}));
 const c=new AbortController();c.abort();await assert.rejects(run({signal:c.signal}));
});

test("same-account user updates reset stale receipts without disabling fresh verification",()=>{
 assert.deepEqual(scopedMembershipAuthTransition("TOKEN_REFRESHED",userId,userId),{owner:userId,reset:false});
 assert.deepEqual(scopedMembershipAuthTransition("USER_UPDATED",userId,userId),{owner:userId,reset:true});
 assert.deepEqual(scopedMembershipAuthTransition("SIGNED_OUT",userId,userId),{owner:"",reset:true});
 assert.deepEqual(scopedMembershipAuthTransition("SIGNED_IN",userId,other),{owner:other,reset:true});
 assert.deepEqual(scopedMembershipAuthTransition("SIGNED_IN","",userId),{owner:userId,reset:true});
});
test("invalid post-RPC token cannot confirm membership",async()=>{
 for(const token of ["","bad token","a".repeat(8193)]){
  let calls=0;
  await assert.rejects(run({getSession:async()=>({userId,token:++calls===1?"fixture":token})}),/Group request not confirmed/);
 }
});
test("aborted in-flight response cannot restore stale membership",async()=>{
 const controller=new AbortController();
 await assert.rejects(run({signal:controller.signal,rpc:async()=>{controller.abort();return {data:receipt,error:null};}}),/cancelled|not confirmed/);
});
