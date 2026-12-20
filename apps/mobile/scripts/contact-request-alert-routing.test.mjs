import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {notificationPath,noticeMatches} from "../src/native/notifications.ts";
import {alertCategory} from "../../../lib/alerts/localized-copy.ts";
const notice={id:"11111111-1111-4111-8111-111111111111",target_type:"contact_request",target_id:"22222222-2222-4222-8222-222222222222",notification_type:"new_contact_request",title:"New HoopChat request",body:"Open HoopChat to review your request.",read_at:null};
test("request alerts route to existing gated review screens, never directly to a pending conversation",()=>{
 assert.equal(notificationPath(notice),"\/notifications?tab=requests");
 assert.equal(notificationPath(notice,"web"),"\/messages");
 for(const id of ["../account","abc","https://other.test"])assert.equal(notificationPath({...notice,target_id:id}),null);
 assert.equal(noticeMatches(notice,"messages"),true);
 assert.equal(noticeMatches(notice,"clubs"),false);
 assert.equal(alertCategory("en",notice.notification_type,notice.target_type),"Requests");
});
test("the web contact button requires a real pending insert and exact recipient response receipt",()=>{
 const source=readFileSync(new URL("../../../components/PlayerContactButton.tsx",import.meta.url),"utf8");
 const send=source.slice(source.indexOf("async function sendRequest()"),source.indexOf("async function respond("));
 const respond=source.slice(source.indexOf("async function respond("),source.indexOf("async function sendMessage()"));
 assert.match(send,/\.insert\([\s\S]*?\.select\("id,requester_id,player_id,message,status,created_at"\)\.single\(\)/);
 assert.match(send,/!row\?\.id\|\|row\.requester_id!==userId\|\|row\.player_id!==playerId\|\|row\.status!=="pending"/);
 assert.match(respond,/\.eq\("id",request.id\)\.eq\("player_id",userId\)\.eq\("status","pending"\)/);
 assert.match(respond,/row\?\.id!==request.id\|\|row\?\.requester_id!==request.requester_id\|\|row\?\.player_id!==userId\|\|row\?\.status!==status/);
 for(const fn of [send,respond]){
  assert.match(fn,/supabase\.auth\.getUser\(\)/);
  assert.match(fn,/finally\{requestMutation.current=false;setBusy\(false\);\}/);
 }
});
