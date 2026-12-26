import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";

const localRequire=createRequire(import.meta.url);
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test("web bell uses the current owner's exact unread receipt and refreshes on private-group read or mute",async()=>{
 const handlers=new Map();
 const alertChange="hoopcheck:private-group-alerts-changed";
 const uid="aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
 const alternate="bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
 let who=uid,count=19,pending=0,onAuth;
 const make=(items)=>({select(){return this;},eq(_column,id){assert.equal(id,who);return this;},order(){return this;},limit(){return this;},
 setHeader(key,value){assert.equal(key,"Authorization");assert.equal(value,"Bearer "+who);return this;},abortSignal(){return Promise.resolve({error:null,data:items});}});
 const client={from:()=>make([]),auth:{onAuthStateChange(handler){onAuth=handler;return {data:{subscription:{unsubscribe(){}}}};}}};
 const stubs={
  "../lib/supabase":{supabase:client},
  "../lib/follow-account-web":{useFollowPendingCount:owner=>owner===who?pending:0},
  "../lib/mobile-copy/follow-privacy-copy":{followPrivacyText:()=>"Follow requests"},
  "../lib/mobile-copy/private-group-notification-copy":{PRIVATE_GROUP_ALERTS_CHANGED:alertChange,privateGroupNoticeCopy:()=>({title:"Generic notice",body:"Open the app"})},
  "../lib/hoopgroups/private-group-web-flags":{privateWebGroupNotificationsEnabled:false},
  "./LanguageProvider":{useLanguage:()=>({language:"en",formatNumber:v=>String(v)})},
  "../apps/mobile/src/native/notifications":{
   withAlertDeadline:fn=>fn(new AbortController().signal),
   verifiedAlertSession:(_client,signal,expected)=>{assert.ok(!expected||expected===who);return {uid:who,bearer:"Bearer "+who,signal};},
   readNotifications:async ()=>[{id:"one",target_type:"private_group_event",target_id:"one",notification_type:"private_group_message",title:"never shown",body:"never shown",read_at:null}],
   readUnreadNotificationCount:async(_client,scope)=>{assert.equal(scope.uid,who);return count;},
   markNotificationsRead:async()=>{throw Error("Group previews must not mark read.");},
   notificationPath:()=>null,
  },
 };
 const input=readFileSync(new URL("../../../components/NotificationBell.tsx",import.meta.url),"utf8");
 const code=ts.transpileModule(input,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:id=>stubs[id]??localRequire(id),AbortController,setTimeout,clearTimeout,setInterval,clearInterval,
  document:{visibilityState:"visible",addEventListener(){},removeEventListener(){}},
  window:{addEventListener:(name,cb)=>handlers.set(name,cb),removeEventListener:(name)=>handlers.delete(name)}});
 let tree;
 try{
  await act(async()=>{tree=create(React.createElement(exports.default));});
  const badge=()=>tree.root.findAllByType("b").map(el=>el.props.children);
  assert.deepEqual(badge(),["19"]);
  await act(async()=>{tree.root.findByProps({"aria-label":"Notifications"}).props.onClick();});
  assert.doesNotMatch(JSON.stringify(tree.toJSON()),/never shown/);
  count=0;await act(async()=>{handlers.get(alertChange)();});
  assert.deepEqual(badge(),[]);
  pending=3;await act(async()=>{handlers.get(alertChange)();});
  assert.deepEqual(badge(),["3"]);
  assert.match(JSON.stringify(tree.toJSON()),/Follow requests/);
  assert.equal(tree.root.findAllByType("button").some(b=>b.props.children==="Mark all read"),false);
  who=alternate;count=4;pending=0;
  await act(async()=>{onAuth("SIGNED_IN",{user:{id:who}});await new Promise(resolve=>setTimeout(resolve,5));});
  assert.deepEqual(badge(),["4"]);
  await act(async()=>{onAuth("SIGNED_OUT",null);});
  assert.deepEqual(badge(),[]);
 }finally{if(tree)await act(()=>tree.unmount());}
});

test("web header badge uses verified account count and clears on account switch",()=>{
 const nav=readFileSync(new URL("../../../components/BottomNav.tsx",import.meta.url),"utf8");
 const alerts=readFileSync(new URL("../../../app/notifications/page.tsx",import.meta.url),"utf8");
 assert.match(nav,/badge\?\.owner===userId\?badge\.count:0/);
 // Alerts moved from the player-only dock to the persistent signed-in header.
 const header=readFileSync(new URL("../../../components/SiteHeader.tsx",import.meta.url),"utf8");
 assert.match(header,/\{signedIn&&<HeaderAlertsLink\/>\}/);
 assert.match(nav,/if\(!signedIn\)return null;\s*return <Link href="\/notifications"/);
 assert.match(nav,/unread=signedIn&&badge\?\.owner===userId\?badge\.count:0/);
 assert.match(nav,/useFollowPendingCount\(signedIn&&userId\?userId:null\)/);
 assert.match(nav,/totalUnread=signedIn&&userId\?unread\+pending:0/);
 assert.match(nav,/if\(!signedIn\|\|!userId\)\{setBadge\(null\);return;\}/);
 assert.doesNotMatch(nav,/accountTypeLoading|feedResolving|\/fan-feed|setIdentity|feedItems/);
 assert.match(nav,/\{items\.map/);
 assert.match(nav,/\["\/feed", "hoopFeed", "HoopFeed"\]/);
 assert.match(nav,/const destination = href === "\/" \? "\/dashboard" : href;/);
 assert.match(nav,/setBadge\(null\)/);
 assert.match(nav,/\[signedIn,userId,pathname\]/);
 assert.match(nav,/verifiedAlertSession\(supabase,signal,uid\)/);
 assert.match(nav,/readUnreadNotificationCount\(supabase,scope\)/);
 assert.match(nav,/active&&current===revision/);
 assert.match(nav,/window\.removeEventListener\("hoopcheck:alerts-changed",refresh\)/);
 assert.match(alerts,/window\.dispatchEvent\(new Event\("hoopcheck:alerts-changed"\)\)/);
});
