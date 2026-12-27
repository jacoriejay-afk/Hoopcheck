import {test} from "node:test";
import assert from "node:assert/strict";
import {parseChatThread,readLinkedChatThread} from "../src/native/hoopChatLink.ts";
import {notificationPath,noticeMatches} from "../src/native/notifications.ts";
import {nativeDestination} from "../src/native/deepLinks.ts";
const id="11111111-1111-4111-8111-111111111111",viewer="22222222-2222-4222-8222-222222222222",peer="33333333-3333-4333-8333-333333333333",foreign="44444444-4444-4444-8444-444444444444";
const notice={target_type:"conversation",target_id:id,notification_type:"chat_message",read_at:null};
test("private chat notification routes accept exactly one canonical UUID",()=>{
 assert.equal(notificationPath(notice),"/messages?thread="+id);
 assert.equal(nativeDestination("https://hoopcheck.online"+notificationPath(notice)),"/messages?thread="+id);
 assert.equal(nativeDestination("/messages?thread="+id+"&thread="+peer),"/messages");
 assert.equal(nativeDestination("/messages?conversation="+id),"/messages?conversation="+id);
 assert.equal(nativeDestination("/messages?conversation="+id+"&thread="+peer),"/messages");
 assert.equal(nativeDestination("/messages?conversation="+id+"&thread="+id),"/messages");
 assert.equal(nativeDestination("/fan-live/room/"+id),"/fan-live?gameId="+id);
 assert.equal(notificationPath({...notice,target_id:"../account"}),null);
 assert.equal(parseChatThread([id]),null);
 assert.equal(noticeMatches(notice,"messages"),true);assert.equal(noticeMatches(notice,"clubs"),false);
});
function db(row,sessionOwner=viewer,token="token",onRead=()=>{}){
 const calls=[];const q={setHeader(...args){calls.push(["header",...args]);return q;},abortSignal(){return q;},async maybeSingle(){onRead();return {data:row,error:null};}};
 return {calls,client:{rpc(name,args){calls.push(["rpc",name,args]);return q;},from(){throw Error("Direct-table fallback is prohibited.");},auth:{getSession:async()=>({data:{session:{user:{id:sessionOwner},access_token:token}},error:null})}}};
}
const row={id,requester_id:viewer,player_id:peer,message:null,status:"accepted",created_at:"2026-11-28T00:00:00Z"};
test("older deep link requires exact accepted participant and unchanged bearer",async()=>{
 const {client,calls}=db(row);
 assert.deepEqual(await readLinkedChatThread(client,viewer,id,new Set(),"Bearer token",new AbortController().signal),row);
 assert.deepEqual(calls.find(x=>x[0]==="rpc"),["rpc","resolve_hoopchat_destination",{p_request_id:id}]);
 assert.deepEqual(calls.find(x=>x[0]==="header"),["header","Authorization","Bearer token"]);
 for(const value of [{...row,status:"pending"},{...row,requester_id:foreign},{...row,id:foreign},null]){
 assert.equal(await readLinkedChatThread(db(value).client,viewer,id,new Set(),"Bearer token",new AbortController().signal),null);
 }
 assert.equal(await readLinkedChatThread(client,viewer,id,new Set([peer]),"Bearer token",new AbortController().signal),null);
 await assert.rejects(readLinkedChatThread(db(row,foreign).client,viewer,id,new Set(),"Bearer token",new AbortController().signal));
 await assert.rejects(readLinkedChatThread(db(row,viewer,"rotated").client,viewer,id,new Set(),"Bearer token",new AbortController().signal));
 const c=new AbortController();await assert.rejects(readLinkedChatThread(db(row,viewer,"token",()=>c.abort()).client,viewer,id,new Set(),"Bearer token",c.signal));
});


test("feed, game and private group links discard malformed or competing resource hints",()=>{
 const bad="-".repeat(36);
 assert.equal(nativeDestination("/feed?post="+bad),"/feed");
 assert.equal(nativeDestination("/feed?post="+id+"&post="+peer),"/feed");
 assert.equal(nativeDestination("/feed?post="+id+"#post-"+peer),"/feed");
 assert.equal(nativeDestination("/feed#post-"+id),"/feed?post="+id);
 assert.equal(nativeDestination("/fan-live?gameId="+bad),"/fan-live");
 assert.equal(nativeDestination("/fan-live?gameId="+id+"&gameId="+peer+"&side=womens"),"/fan-live?side=womens");
 for(const hints of ["invitation="+id+"&channel="+peer,"invitation="+id+"&group=players-network","channel="+id+"&channel="+peer,"group=one&group=two"])assert.equal(nativeDestination("/hoopgroups?"+hints),"/hoopgroups");
 assert.equal(nativeDestination("/hoopgroups?channel="+id),"/hoopgroups?channel="+id);
});

test("schedule links preserve the intended Past tab without retaining unrelated parameters",()=>{
 assert.equal(nativeDestination("/live-games?side=womens&section=results&code=discard"),"/fan-live?side=womens&section=past");
 assert.equal(nativeDestination("/fan-live?section=past&section=past"),"/fan-live");
 assert.equal(nativeDestination("/live-games?tab=my-teams&token=discard"),"/fan-live?section=my-teams");
 assert.equal(nativeDestination("/live-games?tab=past"),"/fan-live?section=past");
 assert.equal(nativeDestination("/live-games?section=past&tab=my-teams"),"/fan-live");
 assert.equal(nativeDestination("/live-games?tab=my-teams&tab=my-teams"),"/fan-live");
 assert.equal(nativeDestination("/live-games?gameId="+id+"&tab=my-teams"),"/fan-live?gameId="+id);
 assert.equal(nativeDestination("/fan-live?section=private"),"/fan-live");
 assert.equal(nativeDestination("/fan-live?gameId="+id+"&section=past"),"/fan-live?gameId="+id);
});


test("follower alert opens only the verified current member's followers list",()=>{
 const follower={target_type:"follow_event",notification_type:"new_follower",target_id:id,read_at:null};
 assert.equal(notificationPath(follower),"\/connections?view=followers");
 assert.equal(notificationPath(follower,"web"),"\/connections?mode=followers&self=1");
 assert.equal(notificationPath({...follower,target_id:"not-a-uuid"}),null);
 assert.equal(nativeDestination(notificationPath(follower)),"\/connections?view=followers");
 assert.equal(nativeDestination("/connections?view=followers&view=following"),"/connections");
 assert.equal(nativeDestination("/connections?view=followers&id="+foreign),"\/connections?view=followers");
 assert.equal(noticeMatches(follower,"clubs"),false);
});

test("DM2 in-app notices open only the authenticated direct inbox without starting a peer or a legacy thread",()=>{
 for(const notification_type of ["dm2_message","dm2_request"]){
  const dm2={target_type:"dm2_conversation",target_id:id,notification_type,read_at:null};
  assert.equal(notificationPath(dm2),"/messages?dm=1");assert.equal(notificationPath(dm2,"web"),"/messages?dm=1");
  assert.equal(nativeDestination(notificationPath(dm2)),"/messages?dm=1");
  assert.equal(noticeMatches(dm2,"messages"),true);assert.equal(noticeMatches(dm2,"clubs"),false);
  assert.equal(notificationPath({...dm2,target_id:"../../account"}),null);
 }
 for(const route of ["/messages?dm=1&peer="+peer,"/messages?dm=1&thread="+id,"/messages?dm=1&groupNotice="+id,"/messages?dm=1&dm=1","/messages?dm=2","/messages?dm=1#peer-"+peer])assert.equal(nativeDestination(route),"/messages");
});
