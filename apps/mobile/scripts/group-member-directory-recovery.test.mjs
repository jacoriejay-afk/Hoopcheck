import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import * as access from "../src/native/groupAccess.ts";
const require=createRequire(import.meta.url),ts=require("typescript");
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,"0")}`;
const uid=id(1),space=id(900),other=id(901),member=(n,extra={})=>({user_id:id(n),name:`Member ${n}`,role:"member",channels:[],...extra});
const ownerSnapshot=(group=space)=>({space_id:group,is_owner:true,can_moderate:true,members:[],contacts:[],private_channels:[],banned:[],invitations:[],pending_invites:[],queue:[]});
const page=(rows,has_more=false,group=space)=>({space_id:group,rows,has_more});
function fixture(reply,token="fixture"){
 let authListener;const calls=[];
 const client={auth:{getSession:async()=>({data:{session:{user:{id:uid},access_token:token}},error:null}),getUser:async()=>({data:{user:{id:uid}},error:null}),onAuthStateChange(fn){authListener=fn;return {data:{subscription:{unsubscribe(){authListener=undefined;}}}};}},rpc(name,args){calls.push({name,args});return {setHeader(k,v){assert.equal(k,"Authorization");assert.equal(v,"Bearer "+token);return this;},async abortSignal(){return {error:null,data:await reply(name,args)};}};}};
 return {client,calls,event:(event,session)=>authListener?.(event,session)};
}
const read=(data,after=null,token="fixture")=>access.readGroupMemberPage(fixture(()=>data,token).client,uid,space,after,"",new AbortController().signal);
test("valid keyset page advances to its last member and final page stops",async()=>{
 const rows=Array.from({length:50},(_,i)=>member(i+2));
 assert.deepEqual(await read(page(rows,true)),{members:rows,next:id(51)});
 assert.deepEqual(await read(page([member(52)]),id(51)),{members:[member(52)],next:null});
});
test("backward, repeated and out-of-order UUIDs cannot advance roster pagination",async()=>{
 for(const [rows,after] of [[[member(3),member(2)],null],[[member(2),member(2)],null],[[member(2)],id(3)],[[member(3)],id(3)]])await assert.rejects(read(page(rows),after),/Invalid group roster/);
 const alpha="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
 await assert.rejects(read(page([member(2,{user_id:alpha}),member(3,{user_id:alpha.toUpperCase()})])),/Invalid group roster/);
});
test("owner identity and unique channel grants are checked",async()=>{
 assert.equal((await read(page([member(1,{role:"owner"})]))).members[0].role,"owner");
 for(const row of [member(2,{role:"owner"}),member(1),member(2,{channels:[id(50),id(50)]})])await assert.rejects(read(page([row])),/Invalid group roster/);
});
test("foreign group, oversized page and false next-page claims fail closed",async()=>{
 for(const result of [page([member(2)],false,other),page([member(2)],true),page(Array.from({length:51},(_,i)=>member(i+2)))])await assert.rejects(read(result),/Group roster unavailable/);
});
test("malformed bearer is rejected without an RPC",async()=>{
 for(const token of ["","bad token","x".repeat(16385)]){
  const f=fixture(()=>page([]),token);
  await assert.rejects(access.readGroupMemberPage(f.client,uid,space,null,"",new AbortController().signal),/Sign in again/);
  assert.equal(f.calls.length,0);
 }
});
// Exercise the actual shared hook using a deterministic hook-state fixture.
// No renderer, hosted database, provider, or native module is involved.
function hookHost(){
 const slots=[];let index=0,pending=[];
 const react={useState(initial){const i=index++;if(!slots[i])slots[i]={value:typeof initial==="function"?initial():initial};return [slots[i].value,value=>{slots[i].value=typeof value==="function"?value(slots[i].value):value;}];},useRef(initial){const i=index++;return slots[i]??(slots[i]={current:initial});},useEffect(effect,deps){const i=index++;const prior=slots[i];if(!prior||deps.some((v,j)=>v!==prior.deps[j]))pending.push(()=>{prior?.cleanup?.();slots[i]={deps,cleanup:effect()};});}};
 const source=readFileSync(new URL("../src/native/useGroupAccess.ts",import.meta.url),"utf8");
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,AbortController,require:name=>name==="react"?react:access});
 return {render(client,group=space,flush=true){index=0;const output=exports.useGroupAccess(client,uid,group,()=>{});if(flush){const effects=pending;pending=[];effects.forEach(run=>run());}return output;},cleanup(){for(const slot of slots)slot?.cleanup?.();}};
}
test("failed next-page read retains last committed cursor; retry refreshes that page",async()=>{
 const rows=Array.from({length:50},(_,i)=>member(i+2));let failNext=true;
 const f=fixture((name,args)=>name==="hoop_group_access_snapshot"?ownerSnapshot():args.p_after===null?page(rows,true):failNext?Promise.reject(Error("network")):page([member(52)]));
 const h=hookHost();try{
  h.render(f.client);await h.render(f.client).run();let ui=h.render(f.client);assert.equal(ui.rosterPage,1);assert.equal(ui.rosterNext,id(51));
  await ui.pageRoster("next");ui=h.render(f.client);assert.equal(ui.snapshot,null);assert.equal(ui.rosterPage,1);
  failNext=false;await ui.run();ui=h.render(f.client);assert.equal(ui.rosterPage,1);assert.equal(f.calls.at(-1).args.p_after,null);
  await ui.pageRoster("next");ui=h.render(f.client);assert.equal(ui.rosterPage,2);assert.equal(ui.snapshot.members[0].user_id,id(52));
  await ui.pageRoster("previous");assert.equal(h.render(f.client).rosterPage,1);
 }finally{h.cleanup();}
});
test("old group snapshot and stale action closure are concealed before new effects run",async()=>{
 const f=fixture((name,args)=>name==="hoop_group_access_snapshot"?ownerSnapshot(args.p_space):page([],false,args.p_space));
 const h=hookHost();try{
  h.render(f.client);await h.render(f.client).run();const old=h.render(f.client);assert.ok(old.snapshot);
  const changed=h.render(f.client,other,false);assert.equal(changed.snapshot,null);const before=f.calls.length;
  assert.equal(await old.run({action:"ban_member",target:id(2)}),false);assert.equal(f.calls.length,before);
  h.render(f.client,other);await h.render(f.client,other).run();assert.equal(h.render(f.client,other).snapshot.space_id,other);
 }finally{h.cleanup();}
});
test("sign-out and same-owner sign-in discard old permissions and reset cursor",async()=>{
 const f=fixture((name,args)=>name==="hoop_group_access_snapshot"?ownerSnapshot():page([]));
 const h=hookHost();try{
  h.render(f.client);await h.render(f.client).run();const old=h.render(f.client);assert.ok(old.snapshot);
  f.event("SIGNED_IN",{user:{id:uid}});assert.equal(h.render(f.client).snapshot,null);const before=f.calls.length;assert.equal(await old.run({action:"ban_member",target:id(2)}),false);assert.equal(f.calls.length,before);await h.render(f.client).run();assert.ok(h.render(f.client).snapshot);
  f.event("SIGNED_OUT",null);assert.equal(h.render(f.client).snapshot,null);assert.equal(await h.render(f.client).run(),false);
 }finally{h.cleanup();}
});
