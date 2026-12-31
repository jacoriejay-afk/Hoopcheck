import assert from "node:assert/strict";
import {test} from "node:test";
import {readNotifications,readUnreadNotificationCount,markNotificationsRead} from "../src/native/notifications.ts";

const uid="11111111-1111-4111-8111-111111111111";
function fixture(result){
 const calls=[];
 const query={then(resolve,reject){return Promise.resolve(result).then(resolve,reject);}};
 for(const name of ["select","eq","not","is","order","limit","setHeader","abortSignal","update","or"])
  query[name]=(...args)=>{calls.push([name,...args]);return query;};
 return {calls,client:{from(table){assert.equal(table,"notifications");return query;}}};
}
function excludesChat(calls){
 const rule=calls.find(([name,column,operator])=>name==="not"&&column==="target_type"&&operator==="in");
 assert.ok(rule);
 for(const target of ["conversation","contact_request","dm2_conversation","private_group_event"])assert.ok(rule[3].includes(target));
}
test("activity rows and badge totals exclude chat notifications",async()=>{
 const f=fixture({data:[],count:3,error:null});
 assert.deepEqual(await readNotifications(f.client,uid),[]);
 excludesChat(f.calls);
 f.calls.length=0;
 assert.equal(await readUnreadNotificationCount(f.client,{uid,bearer:"Bearer fixture",signal:new AbortController().signal}),3);
 excludesChat(f.calls);
});
test("marking all activity read leaves chat notifications untouched",async()=>{
 const f=fixture({data:[],error:null});
 await markNotificationsRead(f.client,uid);
 excludesChat(f.calls);
});
