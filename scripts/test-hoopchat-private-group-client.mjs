import assert from "node:assert/strict";
import {readPrivateGroups,readPrivateGroupMessages,readPrivateGroupMembers,mutatePrivateGroup,isAcceptedGroupContact,readPrivateGroupTyping,setPrivateGroupTyping,verifiedPrivateGroupRefreshTopic} from "../lib/hoopgroups/private-chat.ts";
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

const replyId=id(8), session=id(9);
const enhancedData={...fixtures,hoopchat_private_group_messages:{messages:[{...fixtures.hoopchat_private_group_messages.messages[0],reply_to_id:replyId,reply_preview:{id:replyId,sender_id:peer,body:"Screen left"},reactions:[{emoji:"🏀",count:1,reacted:true}]}],has_more:false}};
assert.deepEqual((await readPrivateGroupMessages(mock({data:enhancedData}).client,uid,group,null,sig(),true)).messages[0].reply_preview,{id:replyId,sender_id:peer,body:"Screen left"});
assert.equal((await readPrivateGroupMessages(mock({data:enhancedData}).client,uid,group,null,sig())).messages[0].reactions,undefined);
const badPreview=structuredClone(enhancedData);
badPreview.hoopchat_private_group_messages.messages[0].reply_preview.id=id(10);
await assert.rejects(readPrivateGroupMessages(mock({data:badPreview}).client,uid,group,null,sig(),true),/reply preview/);
const badReaction=structuredClone(enhancedData);
badReaction.hoopchat_private_group_messages.messages[0].reactions.push({emoji:"x",count:1,reacted:true});
await assert.rejects(readPrivateGroupMessages(mock({data:badReaction}).client,uid,group,null,sig(),true));
const candidate=mock({data:{...fixtures,hoopchat_private_group_react:true,hoopchat_private_group_typing_set:true,hoopchat_private_group_typing:[{user_id:peer,display_name:"Fixture contact"}]}});
assert.equal(await mutatePrivateGroup(candidate.client,uid,{kind:"send",groupId:group,messageId:msg,body:"Reply",replyToId:replyId},sig()),true);
assert.deepEqual(candidate.calls.at(-1).args,{p_group_id:group,p_message_id:msg,p_body:"Reply",p_reply_to_id:replyId});
await mutatePrivateGroup(candidate.client,uid,{kind:"react",groupId:group,messageId:msg,emoji:"🏀",reacted:false},sig());
assert.deepEqual(candidate.calls.at(-1).args,{p_group_id:group,p_message_id:msg,p_emoji:"🏀",p_reacted:false});
await setPrivateGroupTyping(candidate.client,uid,group,true,sig());
assert.deepEqual(candidate.calls.at(-1),{name:"hoopchat_private_group_typing_set",args:{p_group_id:group,p_typing:true}});
assert.deepEqual(await readPrivateGroupTyping(candidate.client,uid,group,sig()),[{user_id:peer,display_name:"Fixture contact"}]);
const exact="x."+Buffer.from(JSON.stringify({session_id:session})).toString("base64url")+".x";
const verifiedFixture=(owner=uid,latest=exact)=>{
 let n=0;
 return {auth:{getSession:async()=>({data:{session:{user:{id:uid},access_token:n++?latest:exact}},error:null}),getUser:async token=>{assert.equal(token,exact);return {data:{user:{id:owner}},error:null};}}};
};
assert.equal(await verifiedPrivateGroupRefreshTopic(verifiedFixture(),uid,sig()),"hoopchat-pg-session:"+session);
assert.equal(await verifiedPrivateGroupRefreshTopic(verifiedFixture(peer),uid,sig()),null);
assert.equal(await verifiedPrivateGroupRefreshTopic(verifiedFixture(uid,"rotated"),uid,sig()),null);
console.log("PASS enhanced group contracts: opt-in reply/reaction decode, same-message reaction RPC, boolean-only typing payload, fresh verified session topic");
