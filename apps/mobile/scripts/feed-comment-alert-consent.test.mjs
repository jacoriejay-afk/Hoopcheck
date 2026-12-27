import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {updateFeedCommentAlertConsent} from "../src/native/feedCommentAlertConsent.ts";
import {feedCommentAlertCopy,feedCommentNoticeCopy,feedCommentNoticeKind,FEED_COMMENT_ALERT_KINDS} from "../../../lib/mobile-copy/feed-comment-alert-copy.ts";
import {notificationPath,noticeSearchMatches} from "../src/native/notifications.ts";
import {alertCopy} from "../../../lib/alerts/localized-copy.ts";
const uid="11111111-1111-4111-8111-111111111111",foreign="22222222-2222-4222-8222-222222222222";
function fixture({data=false,error=null,wrongOwner=false,wrongUser=false,switchOwner=false,switchToken=false,abort=false}={}){
 const ctrl=new AbortController(),calls=[];let reads=0;
 const db={auth:{
  getSession:async()=>({error:null,data:{session:{user:{id:wrongOwner||(++reads>=3&&switchOwner)?foreign:uid},access_token:reads>=3&&switchToken?"changed-token":"signed-fixture"}}}),
  getUser:async token=>{assert.equal(token,"signed-fixture");return {error:null,data:{user:{id:wrongUser?foreign:uid}}};}
 },rpc(name,args){calls.push({name,args});return {
  setHeader(header,value){calls.push({header,value});return this;},
  abortSignal(signal){assert.equal(signal,ctrl.signal);if(abort)ctrl.abort();return Promise.resolve({data,error});}
 };}};
 return {db,ctrl,calls};
}
test("only explicit signed category status/allow/disable RPCs; never passes a recipient ID",async()=>{
 for(const kind of FEED_COMMENT_ALERT_KINDS){
  for(const enabled of [null,true,false]){
   const value=enabled===true;
   const {db,ctrl,calls}=fixture({data:value});
   assert.equal(await updateFeedCommentAlertConsent(db,uid,kind,enabled,ctrl.signal),value);
   assert.deepEqual(calls,[
    enabled===null?{name:"hoopfeed_comment_alert_status",args:{p_kind:kind}}:{name:"hoopfeed_comment_alert_consent",args:{p_kind:kind,p_enabled:enabled}},
    {header:"Authorization",value:"Bearer signed-fixture"}
   ]);
  }
 }
});
test("foreign callers, stale bearer, aborted request, dark refusal and malformed results fail closed",async()=>{
 for(const options of [{wrongOwner:true},{wrongUser:true},{switchOwner:true},{switchToken:true},{abort:true},{data:false},{data:"true"},{error:{message:"denied"},data:true}]){
  const {db,ctrl,calls}=fixture({data:true,...options});
  await assert.rejects(updateFeedCommentAlertConsent(db,uid,"comment",true,ctrl.signal));
  if(options.wrongOwner||options.wrongUser)assert.equal(calls.length,0);
 }
 const {db,ctrl,calls}=fixture({data:true});
 await assert.rejects(updateFeedCommentAlertConsent(db,uid,"check",true,ctrl.signal));assert.equal(calls.length,0);
 await assert.rejects(updateFeedCommentAlertConsent(db,uid,"reply",false,ctrl.signal));
});
test("every supported locale has independent controls and generic notice content; routes and localized search remain existing",()=>{
 const locales=Object.keys(alertCopy);assert.equal(locales.length,19);
 for(const language of locales){
  const comment=feedCommentAlertCopy(language,"comment"),reply=feedCommentAlertCopy(language,"reply");
  assert.notEqual(comment.label,reply.label);assert.notEqual(comment.title,reply.title);
  assert.ok(Object.values(comment).every(v=>typeof v==="string"&&v.length));
  for(const type of ["feed_post_comment","feed_post_reply"]){
   const notice={target_type:"feed_post",target_id:uid,notification_type:type,title:"server title",body:"server body"};
   const words=feedCommentNoticeCopy(language,notice);assert.ok(words);
   assert.equal(noticeSearchMatches({...notice,...words},words.title),true);
   assert.equal(notificationPath(notice),"/feed?post="+uid);
   assert.equal(notificationPath(notice,"web"),"/feed#post-"+uid);
  }
 }
 assert.equal(feedCommentNoticeKind({target_type:"conversation",notification_type:"feed_post_reply"}),null);
 assert.equal(feedCommentNoticeKind({target_type:"feed_post",notification_type:"feed_post_check"}),null);
});
test("actual web/native inbox settings are default-dark, explicitly invoked, account-fenced and category-specific",()=>{
 for(const path of ["../../../app/notifications/page.tsx","../app/notifications.tsx"]){
  const source=readFileSync(new URL(path,import.meta.url),"utf8");
  assert.match(source,/HOOPCHECK_FEED_COMMENT_ALERTS_ENABLED==="true"/);
  assert.match(source,/FEED_COMMENT_ALERT_KINDS\.map\(kind=>/);
  for(const enabled of ["null","true","false"])assert.ok(source.includes("updateCommentPreference(kind,"+enabled+")"));
  assert.match(source,/setCommentPreferences\(\{\}\);setCommentPreferenceErrors\(\{\}\)/);
  const handler=source.slice(source.indexOf("async function updateCommentPreference"));
  assert.match(handler,/withAlertDeadline\(signal=>updateFeedCommentAlertConsent\(supabase,uid,kind,enabled,signal\)\)/);
  assert.match(handler,/if\(rev!==generation\.current\|\|owner\.current!==uid/);
  assert.match(handler,/filter\(n=>feedCommentNoticeKind\(n\)!==kind\)/);
  assert.match(handler,/if\(pushLock\.current===rev\)\{pushLock\.current=null;if\(rev===generation\.current\)/);
  assert.equal((source.match(/updateFeedCommentAlertConsent\(supabase/g)||[]).length,1);
 }
});
