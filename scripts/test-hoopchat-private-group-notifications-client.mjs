import assert from "node:assert/strict";
import {readPrivateGroupNotificationPreferences,resolvePrivateGroupNotification,setPrivateGroupNotificationPreferences} from "../lib/hoopgroups/private-chat.ts";
import {privateGroupNoticeEvent,privateGroupNoticeUrl} from "../lib/hoopgroups/private-group-notice-route.ts";
import {notificationPath,readNotifications,noticeMatches} from "../apps/mobile/src/native/notifications.ts";
import {nativeDestination} from "../apps/mobile/src/native/deepLinks.ts";
import {privateGroupNoticeCopy} from "../lib/mobile-copy/private-group-notification-copy.ts";
const uuid=n=>`11111111-1111-4111-8111-${String(n).padStart(12,"0")}`;
const user=uuid(1),group=uuid(2),event=uuid(3);
const scope=new AbortController().signal;
const notice={id:event,target_type:"private_group_event",notification_type:"private_group_message",target_id:event,read_at:null,title:"PRIVATE CLUBE NAME",body:"PRIVATE MESSAGE",created_at:"2026-12-14T10:00:00Z"};
const url=`/messages?groupNotice=${event}`;
assert.equal(notificationPath(notice),null);
assert.equal(notificationPath(notice,"web",true),url);
assert.equal(nativeDestination(url),url);
assert.equal(nativeDestination(url+"&groupNotice="+group),"/messages");
assert.equal(nativeDestination(url+"&thread="+group),"/messages");
assert.equal(nativeDestination(url+"&conversation="+group),"/messages");
assert.equal(privateGroupNoticeEvent([event]),null);
assert.equal(privateGroupNoticeEvent(event,group),null);
assert.equal(privateGroupNoticeUrl("/hoopgroups"),null);
assert.equal(notificationPath({...notice,target_id:"bad"},"native",true),null);
assert.equal(noticeMatches(notice,"groups"),true);
assert.equal(noticeMatches(notice,"clubs"),false);

function fixture({target={group_id:group},rotate=false,deny=false}={}){
 let requests=0,muted=false;
 const calls=[];
 const object={auth:{getSession:async()=>({data:{session:{user:{id:user},access_token:requests++&&rotate?"different":"token"}},error:null})},
 rpc(name,args){
   calls.push([name,args]);return {setHeader(header,value){assert.equal(header,"Authorization");assert.equal(value,"Bearer token");return this;},async abortSignal(signal){
    assert.equal(signal.aborted,false);
    if(name.endsWith("_target"))return {data:target,error:deny?{message:"not authorized"}:null};
    if(name.endsWith("_set")){muted=args.p_muted;return {data:true,error:null};}
    assert.ok(name.endsWith("_preferences"));return {data:{muted},error:null};
   }};
 },
 from(){return {select(){return this;},eq(){return this;},order(){return this;},async limit(){return {data:[notice],error:null};}};}};
 return {object,calls};
}
assert.equal(await resolvePrivateGroupNotification(fixture().object,user,event,scope),group);
assert.equal(await resolvePrivateGroupNotification(fixture({target:null}).object,user,event,scope),null);
await assert.rejects(resolvePrivateGroupNotification(fixture({target:{group_id:"not-a-uuid"}}).object,user,event,scope));
await assert.rejects(resolvePrivateGroupNotification(fixture({rotate:true}).object,user,event,scope),/Account changed/);
await assert.rejects(resolvePrivateGroupNotification(fixture({deny:true}).object,user,event,scope),/could not be confirmed/);
const {object,calls}=fixture();
assert.deepEqual(await setPrivateGroupNotificationPreferences(object,user,group,true,scope),{muted:true});
assert.deepEqual(calls,[["hoopchat_private_group_notification_set",{p_group_id:group,p_muted:true}],["hoopchat_private_group_notification_preferences",{p_group_id:group}]]);
assert.deepEqual(await readPrivateGroupNotificationPreferences(object,user,group,scope),{muted:true});
const rendered=await readNotifications(object,user);
assert.equal(rendered[0].title,"New private group activity");
assert.equal(rendered[0].body,"Open HoopChat to view it.");
assert.notEqual(privateGroupNoticeCopy("ar").mute,privateGroupNoticeCopy("en").mute);
console.log("PASS private-group alerts: opaque routing only, account scope and access rejection, generic presentation, and persisted mute read-back");
