import {test} from "node:test";
import assert from "node:assert/strict";
import {readGroupChannelAccess,readGroupBlockedIds} from "../src/native/hoopGroupsChannelAccess.ts";
import {readGroupDirectoryPage} from "../src/native/groupDirectoryPage.ts";
import {resolveGroupChannelLink} from "../src/native/groupAlertLinks.ts";
const owner="11111111-1111-4111-8111-111111111111",space="22222222-2222-4222-8222-222222222222",channel="33333333-3333-4333-8333-333333333333";
const bearer="Bearer token";
const channelRow={id:channel,space_id:space,slug:"general",name:"General",sort_index:0};
const spaceRow={id:space,slug:"basketball",name:"Basketball",category:"global",description:"",owner_id:owner,accent_color:"orange",icon_key:"basketball"};
const directory={rows:[{...spaceRow,joined:true}],channels:[channelRow],has_more:false};
const session={data:{session:{user:{id:owner},access_token:"token"}},error:null};
function fixture(stage){
 let enter,release;const entered=new Promise(resolve=>{enter=resolve;});let calls=[];
 const response=(name,value)=>{calls.push(name);if(name===stage){enter();return new Promise(resolve=>{release=()=>resolve(value);});}return Promise.resolve(value);};
 const ok=data=>({data,error:null});
 const rows={hoop_group_spaces:{...spaceRow,visibility:"public"},hoop_group_channels:{...channelRow,visibility:"public"},hoop_group_members:{space_id:space,user_id:owner},user_blocks:[]};
 const query=(name,value)=>{const q={select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,gt:()=>q,setHeader:(k,v)=>{assert.equal(k,"Authorization");assert.equal(v,bearer);return q;},abortSignal:()=>q,maybeSingle:()=>response(name,value),then:(yes,no)=>response(name,value).then(yes,no)};return q;};
 const db={from:t=>query(t,ok(rows[t])),rpc:()=>query("directory",ok(directory)),auth:{getSession:()=>response("session",session)}};
 return {db,entered,release:()=>release(),calls};
}
const cases=[
 ["channel access","hoop_group_spaces",(db,s)=>readGroupChannelAccess(db,space,channel,bearer,s),/Channel access unavailable/],
 ["blocked accounts","user_blocks",(db,s)=>readGroupBlockedIds(db,owner,bearer,s),/Blocked accounts could not be verified/],
 ["directory fetch","directory",(db,s)=>readGroupDirectoryPage(db,owner,bearer,{query:"",mode:"all",after:null},s),/Community directory unavailable/],
 ["directory session","session",(db,s)=>readGroupDirectoryPage(db,owner,bearer,{query:"",mode:"all",after:null},s),/Community directory unavailable/],
 ["discussion channel","hoop_group_channels",(db,s)=>resolveGroupChannelLink(db,owner,channel,bearer,s),/Discussion unavailable/],
 ["discussion membership","hoop_group_members",(db,s)=>resolveGroupChannelLink(db,owner,channel,bearer,s),/Discussion unavailable/],
 ["discussion session","session",(db,s)=>resolveGroupChannelLink(db,owner,channel,bearer,s),/Discussion unavailable/],
];
for(const [name,stage,run,error] of cases)test(name+" settles ignored cancellation without late authorization",async()=>{
 const f=fixture(stage),controller=new AbortController();
 const operation=run(f.db,controller.signal);
 await f.entered;controller.abort();await assert.rejects(operation,error);
 const count=f.calls.length;f.release();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.calls.length,count);
});
test("ordinary group directory and discussion resolution retain caller scope",async()=>{
 const f=fixture("none"),signal=new AbortController().signal;
 const page=await readGroupDirectoryPage(f.db,owner,bearer,{query:"",mode:"all",after:null},signal);
 assert.deepEqual(page.joined,[space]);assert.equal(page.channels[0].id,channel);
 const linked=await resolveGroupChannelLink(f.db,owner,channel,bearer,signal);assert.equal(linked.space.id,space);
});
