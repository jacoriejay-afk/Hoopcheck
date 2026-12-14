import assert from "node:assert/strict";
import {readPrivateGroups,readPrivateGroupMessages,readPrivateGroupMembers,mutatePrivateGroup,isAcceptedGroupContact} from "../lib/hoopgroups/private-chat.ts";
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,"0")}`;
const uid=id(1),peer=id(2),group=id(3),msg=id(4),at="2026-12-14T00:00:00Z";
const sig=()=>new AbortController().signal;
const fixtures={
 hoopchat_private_groups:{groups:[{id:group,name:"Fourth Quarter",role:"owner",unread_count:0,last_message_at:null}],invitations:[]},
 hoopchat_private_group_members:[{user_id:uid,role:"owner",display_name:"Fixture owner"}],
 hoopchat_private_group_messages:{messages:[{id:msg,sender_id:uid,body:"Watch the last possession",created_at:at}],has_more:false},
 hoopchat_private_group_create:group,hoopchat_private_group_send:true,hoopchat_private_group_read:true,
 hoopchat_private_group_invite:true,hoopchat_private_group_manage:true,hoopchat_private_group_respond:true
};
function mock({data=fixtures,ownerAfter=uid,tokenAfter="token",error=false}={}){
 let reads=0;const calls=[];
 const client={auth:{async getSession(){const first=reads++===0;return {data:{session:{user:{id:first?uid:ownerAfter},access_token:first?"token":tokenAfter}},error:null};}},
  rpc(name,args){calls.push({name,args});return {
   setHeader(header,value){assert.equal(header,"Authorization");assert.equal(value,"Bearer token");return this;},
   async abortSignal(signal){assert.equal(signal.aborted,false);return {data:data[name],error:error?{message:"denied"}:null};}
  };}};
 return {client,calls};
}
assert.deepEqual(await readPrivateGroups(mock().client,uid,sig()),fixtures.hoopchat_private_groups);
assert.deepEqual(await readPrivateGroupMembers(mock().client,uid,group,sig()),fixtures.hoopchat_private_group_members);
assert.deepEqual(await readPrivateGroupMessages(mock().client,uid,group,null,sig()),{messages:fixtures.hoopchat_private_group_messages.messages,hasMore:false});
const operations=[
 [{kind:"create",groupId:group,name:" Fourth Quarter "},"create",{p_name:"Fourth Quarter",p_group_id:group},group],
 [{kind:"send",groupId:group,messageId:msg,body:" Watch the last possession "},"send",{p_group_id:group,p_message_id:msg,p_body:"Watch the last possession"},true],
 [{kind:"read",groupId:group,messageId:msg},"read",{p_group_id:group,p_message_id:msg},true],
 [{kind:"invite",groupId:group,target:peer},"invite",{p_group_id:group,p_user_id:peer},true],
 [{kind:"respond",groupId:group,accept:true},"respond",{p_group_id:group,p_accept:true},true],
 [{kind:"manage",groupId:group,target:peer,action:"remove"},"manage",{p_group_id:group,p_user_id:peer,p_action:"remove"},true],
];
for(const [change,name,args,proof] of operations){
 const {client,calls}=mock();
 assert.equal(await mutatePrivateGroup(client,uid,change,sig()),proof);
 assert.deepEqual(calls,[{name:"hoopchat_private_group_"+name,args}]);
}
await assert.rejects(readPrivateGroups(mock({ownerAfter:peer}).client,uid,sig()),/Account changed/);
await assert.rejects(readPrivateGroups(mock({tokenAfter:"replaced"}).client,uid,sig()),/Account changed/);
await assert.rejects(readPrivateGroupMembers(mock({data:{...fixtures,hoopchat_private_group_members:[]}}).client,uid,group,sig()),/membership/);
await assert.rejects(mutatePrivateGroup(mock({error:true}).client,uid,operations[1][0],sig()),/could not be confirmed/);
assert.ok(isAcceptedGroupContact(uid,peer,{status:"accepted",player_id:uid,requester_id:peer}));
assert.ok(!isAcceptedGroupContact(uid,peer,{status:"pending",player_id:uid,requester_id:peer}));
assert.ok(!isAcceptedGroupContact(uid,peer,{status:"accepted",player_id:uid,requester_id:id(7)}));
console.log("PASS private group mobile/web contract: signed RPC scopes, authorized contact filtering, create/send IDs, read marker, invitation and participant actions");
