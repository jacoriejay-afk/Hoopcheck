import {test} from "node:test";
import assert from "node:assert/strict";
import {requestScopedPin} from "../lib/team-hq/scoped-group-pin.mjs";
const clubId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",groupId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",userId="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",id="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const scope={directory:"women",clubId},membership={...scope,groupId,userId,member:true},post={id,authorId:other,body:"Pinned text",createdAt:"2026-12-01T12:00:00.123456Z"},receipt={...scope,groupId,userId,post};
const run=(changes={})=>requestScopedPin({enabled:true,scope,userId,membership,getSession:async()=>({userId,token:"fixture"}),rpc:async()=>({data:receipt,error:null}),...changes});
test("pin read is caller, group and directory bound with exact receipt",async()=>{
 assert.deepEqual(await run({rpc:async(name,args,token)=>{assert.equal(name,"fan_group_scoped_get_pin");assert.deepEqual(args,{p_directory:"women",p_club:clubId,p_group:groupId});assert.equal(token,"fixture");return {data:receipt,error:null}}}),post);
 assert.equal(await run({rpc:async()=>({data:{...receipt,post:null},error:null})}),null);
 for(const data of [{...receipt,directory:"men"},{...receipt,groupId:other},{...receipt,userId:other},{...receipt,post:{...post,imageUrl:"unsafe"}},{...receipt,post:{...post,createdAt:"invalid"}}])await assert.rejects(run({rpc:async()=>({data,error:null})}));
});
test("no access without current member, flag or matching session; abort and no fallback",async()=>{
 let calls=0;const rpc=async()=>{calls++;return {data:receipt,error:null}};
 await assert.rejects(run({enabled:false,rpc}));await assert.rejects(run({membership:{...membership,member:false},rpc}));
 await assert.rejects(run({getSession:async()=>({userId:other,token:"fixture"}),rpc}));assert.equal(calls,0);
 let n=0;await assert.rejects(run({getSession:async()=>({userId:++n===1?userId:other,token:"fixture"}),rpc}));assert.equal(calls,1);
 const c=new AbortController();c.abort();await assert.rejects(run({signal:c.signal,rpc}));assert.equal(calls,1);
});
