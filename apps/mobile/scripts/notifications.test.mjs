import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { appendNotificationPage, NOTIFICATION_PAGE_SIZE, readNotifications, readUnreadNotificationCount, refreshGroupAlertsForInbox, markNotificationsRead, notificationPath, noticeMatches, noticeSearchMatches, verifiedAlertSession } from '../src/native/notifications.ts';
const uid='11111111-1111-4111-8111-111111111111';
test('alerts read and mark actual read_at fields only for authenticated viewer',async()=>{
  const calls=[];
  const db=createClient('https://fixture.supabase.co','key',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async(input,options)=>{calls.push({url:new URL(String(input)),options});return Response.json([{id:'notice'}]);}}});
  await readNotifications(db,uid);
  const q=calls[0].url.searchParams;
  assert.equal(q.get('user_id'),`eq.${uid}`);assert.equal(q.get('limit'),'100');assert.equal(q.get('order'),'created_at.desc,id.desc');
  assert.equal(q.get('select'),'id,target_type,target_id,notification_type,title,body,read_at,created_at');
  assert.deepEqual(await markNotificationsRead(db,uid,new Date('2026-11-18T00:00:00Z')),{ids:['notice'],readAt:'2026-11-18T00:00:00.000Z'});
  assert.equal(calls[1].options.method,'PATCH');assert.equal(calls[1].url.searchParams.get('user_id'),`eq.${uid}`);assert.equal(calls[1].url.searchParams.get('read_at'),'is.null');
  assert.deepEqual(JSON.parse(calls[1].options.body),{read_at:'2026-11-18T00:00:00.000Z'});
  await assert.rejects(readNotifications(db,'invalid'));await assert.rejects(markNotificationsRead(db,'invalid'));assert.equal(calls.length,2);
});
test('alert targets cannot inject routes and filters match mobile website',()=>{
  for(const [type,path]of[['team','/teams/abc'],['coach','/coaches/abc'],['league','/leagues/abc']])assert.equal(notificationPath({target_type:type,target_id:'abc'}),path);
  assert.equal(notificationPath({target_type:'game',target_id:'abc'}),null);
  assert.equal(notificationPath({target_type:'game',target_id:uid}),`/fan-live?gameId=${uid}`);
  assert.equal(notificationPath({target_type:'game',target_id:uid},'web'),`/fan-live/room/${uid}`);
  for(const target of ['../account','abc?token=x','https://other.test'])assert.equal(notificationPath({target_type:'team',target_id:target}),null);
  for (const type of ['unknown', 'constructor', '__proto__', 'toString']) {
    assert.equal(notificationPath({target_type:type,target_id:'abc'}),null);
  }
  const notice={target_type:'team',notification_type:'review',read_at:null};
  assert.equal(noticeMatches(notice,'reviews'),true);assert.equal(noticeMatches(notice,'unread'),true);assert.equal(noticeMatches(notice,'clubs'),false);assert.equal(noticeMatches(notice,'games'),false);
});
test('denied alert reads and writes report failures without pretending success',async()=>{
  const db=createClient('https://fixture.supabase.co','key',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async()=>Response.json({message:'denied'},{status:403})}});
  await assert.rejects(readNotifications(db,uid));await assert.rejects(markNotificationsRead(db,uid));
});

test('notification history uses viewer-scoped stable timestamp and ID keyset; rejects unsafe cursors',async()=>{
  const calls=[];
  const db=createClient('https://fixture.supabase.co','key',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async(input)=>{calls.push(new URL(String(input)));return Response.json([]);}}});
  const before={id:'22222222-2222-4222-8222-222222222222',created_at:'2026-11-24T10:20:30.123456+00:00'};
  await readNotifications(db,uid,before);
  assert.equal(calls[0].searchParams.get('user_id'),`eq.${uid}`);
  assert.equal(calls[0].searchParams.get('limit'),'100');
  assert.equal(calls[0].searchParams.get('order'),'created_at.desc,id.desc');
  assert.equal(calls[0].searchParams.get('or'),`(created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id}))`);
  await assert.rejects(readNotifications(db,uid,{...before,id:'bad,or'}));
  await assert.rejects(readNotifications(db,uid,{...before,created_at:'2026-11-24T10:20:30Z),id.gt.0'}));
  assert.equal(calls.length,1);
});
test('marking a single alert keeps user scope and preserves other unread alerts',async()=>{
  const id='22222222-2222-4222-8222-222222222222';
  const calls=[];
  const db=createClient('https://fixture.supabase.co','key',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async(input)=>{calls.push(new URL(String(input)));return Response.json([{id}]);}}});
  const now=new Date('2026-11-24T10:20:30Z');
  assert.deepEqual(await markNotificationsRead(db,uid,now,id),{ids:[id],readAt:now.toISOString()});
  assert.equal(calls[0].searchParams.get('user_id'),`eq.${uid}`);
  assert.equal(calls[0].searchParams.get('id'),`eq.${id}`);
  assert.equal(calls[0].searchParams.get('read_at'),'is.null');
});

test('alert search matches loaded text and type, combines terms, and treats input literally',()=>{
  const notice={title:'Team update',body:'New review from a verified player',notification_type:'trust_score'};
  for(const query of ['', '   ', ' TEAM ', 'verified player', 'team TRUST score']) assert.equal(noticeSearchMatches(notice,query),true);
  for(const query of ['unknown', 'team unknown', '.*', 'review,or']) assert.equal(noticeSearchMatches(notice,query),false);
});

test("verified alert session pins caller for read and write, rejects wrong identity and revoked scope",async()=>{
 const calls=[];const id="22222222-2222-4222-8222-222222222222";
 const db=createClient("https://fixture.supabase.co","key",{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async(input,options)=>{calls.push({url:new URL(String(input)),auth:new Headers(options.headers).get("authorization")});return Response.json([{id}]);}}});
 db.auth.getSession=async()=>({error:null,data:{session:{user:{id:uid},access_token:"fixture-token"}}});
 db.auth.getUser=async(token)=>{assert.equal(token,"fixture-token");return {error:null,data:{user:{id:uid}}};};
 const ctrl=new AbortController();const scope=await verifiedAlertSession(db,ctrl.signal,uid);
 await readNotifications(db,uid,undefined,scope);await markNotificationsRead(db,uid,new Date(),id,scope);
 assert.ok(calls.every(c=>c.auth==="Bearer fixture-token"&&c.url.searchParams.get("user_id")==="eq."+uid));
 await assert.rejects(readNotifications(db,id,undefined,scope));ctrl.abort();await assert.rejects(markNotificationsRead(db,uid,new Date(),id,scope));
 db.auth.getUser=async()=>({error:null,data:{user:{id}}});await assert.rejects(verifiedAlertSession(db,new AbortController().signal,uid));assert.equal(calls.length,2);
});

test('older notification pages deduplicate and stop if the cursor cannot advance',()=>{
  const rows=Array.from({length:100},(_,i)=>({id:String(i)}));
  const older=Array.from({length:100},(_,i)=>({id:String(i+99)}));
  assert.deepEqual(appendNotificationPage(rows,older),{rows:[...rows,...older.slice(1)],hasMore:true});
  assert.deepEqual(appendNotificationPage(rows,rows),{rows,hasMore:false});
  assert.deepEqual(appendNotificationPage(rows,[{id:"100"},{id:"100"}]),{rows:[...rows,{id:"100"}],hasMore:false});
  assert.deepEqual(appendNotificationPage(rows,[]),{rows,hasMore:false});
});
test('late cancellation never returns alert content or a confirmed read marker',async()=>{
  for(const write of [false,true]){
    const controller=new AbortController();
    const db=createClient('https://fixture.supabase.co','key',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async()=>{controller.abort();return Response.json([{id:uid}]);}}});
    const scope={uid,bearer:"Bearer fixture-token",signal:controller.signal};
    await assert.rejects(write?markNotificationsRead(db,uid,new Date(),uid,scope):readNotifications(db,uid,undefined,scope),/Invalid alert session/);
  }
});
test('web alerts use the same scoped paging and per-notification read contract',()=>{
  const web=readFileSync(new URL('../../../app/notifications/page.tsx',import.meta.url),'utf8');
  const native=readFileSync(new URL('../app/notifications.tsx',import.meta.url),'utf8');
  assert.match(web,/readNotifications\(supabase,uid,cursor,scope\)/);
  assert.match(web,/appendNotificationPage\(items,older as Notice\[\]\)/);
  assert.match(web,/markNotificationsRead\(supabase,uid,new Date\(\),notificationId,scope\)/);
  assert.match(web,/void markRead\(n.id\)/);
  assert.match(web,/rev!==generation.current\|\|owner.current!==uid/);
  assert.match(native,/appendNotificationPage\(rows, older\)/);
});

test("shared alert pages deduplicate overlapping IDs and stop when the cursor cannot advance",()=>{
 const first=[{id:"a"},{id:"b"}];
 assert.deepEqual(appendNotificationPage(first,[{id:"b"},{id:"c"},{id:"c"}]),{rows:[...first,{id:"c"}],hasMore:false});
 const full=Array.from({length:NOTIFICATION_PAGE_SIZE},(_,i)=>({id:"older-"+i}));
 assert.equal(appendNotificationPage(first,full).hasMore,true);
 assert.equal(appendNotificationPage(first,[...full.slice(0,-1),{id:"b"}]).hasMore,false);
 assert.deepEqual(appendNotificationPage(full,full),{rows:full,hasMore:false});
 assert.deepEqual(appendNotificationPage(first,[]),{rows:first,hasMore:false});
});

test("old alert completions cannot unlock a new account's operation",()=>{
 const web=readFileSync(new URL('../../../app/notifications/page.tsx',import.meta.url),'utf8');
 assert.match(web,/owner\.current=null;setPushPreference\(null\);setPushMessage\(""\);pushLock\.current=null;setPushBusy\(false\);locked\.current=false/);
 assert.match(web,/finally\{if\(rev===generation\.current\)\{locked\.current=false;setLoadingOlder\(false\);\}\}/);
 assert.match(web,/finally\{if\(rev===generation\.current\)\{locked\.current=false;setMarking\(false\);\}\}/);
});

test("push preferences reset at account changes and stale requests cannot unlock current UI",()=>{
 for(const file of ["../../../app/notifications/page.tsx","../app/notifications.tsx"]){
 const screen=readFileSync(new URL(file,import.meta.url),"utf8");
 assert.match(screen,/const pushLock=useRef<number\|null>\(null\)/);
 assert.match(screen,/pushLock\.current===rev\)return/);
 assert.match(screen,/pushLock\.current=rev;setPushBusy\(true\)/);
 assert.match(screen,/finally\s*\{\s*if\(pushLock\.current===rev\)\{pushLock\.current=null;if\(rev===generation\.current\)\{setPushBusy\(false\);(?:flushPushRefresh\(\);)?\}\}|finally\{if\(pushLock\.current===rev\)\{pushLock\.current=null;if\(rev===generation\.current\) setPushBusy\(false\);\}\}/);
 assert.match(screen,/setPushPreference\(null\);setPushMessage\(""\);pushLock\.current=null;setPushBusy\(false\)/);
 }
});

test("club-listed roster alert opens its exact team and remains a club notification",()=>{
 const notice={target_type:"team",target_id:uid,notification_type:"roster_spot",title:"New club-listed opening",body:"A team you follow posted an opportunity.",read_at:null};
 assert.equal(notificationPath(notice),"/teams/"+uid);
 assert.equal(noticeMatches(notice,"clubs"),true);
 assert.equal(noticeMatches(notice,"reviews"),false);
 assert.equal(noticeSearchMatches(notice,"roster spot"),true);
 assert.equal(notificationPath({...notice,target_id:"../account"}),null);
});

test("post notifications reopen the canonical authorized feed detail", () => {
  assert.equal(notificationPath({target_type:"feed_post",target_id:uid}), "/feed?post="+uid);
  assert.equal(notificationPath({target_type:"feed_post",target_id:uid},"web"), "/feed#post-"+uid);
  assert.equal(notificationPath({target_type:"feed_post",target_id:"abc"}), null);
});

test("unread totals count all matching rows without fetching content and pin the caller bearer", async()=>{
  const controller = new AbortController();
  let calls=0;
  const db=createClient('https://fixture.supabase.co','key',{auth:{persistSession:false,autoRefreshToken:false},global:{
    fetch:async(input,options)=>{
      const params=new URL(String(input)).searchParams;
      const headers=new Headers(options.headers);
      assert.equal(options.method,'HEAD');
      assert.equal(params.get('user_id'),`eq.${uid}`);
      assert.equal(params.get('read_at'),'is.null');
      assert.equal(params.get('limit'),null);
      assert.equal(params.get('select'),'id');
      assert.equal(headers.get('authorization'),'Bearer fixture-token');
      assert.equal(headers.get('prefer'),'count=exact');
      if (++calls===2) controller.abort();
      return new Response(null,{headers:{'content-range':'*/1205'}});
    },
  }});
  const scope={uid,bearer:'Bearer fixture-token',signal:controller.signal};
  assert.equal(await readUnreadNotificationCount(db,scope),1205);
  await assert.rejects(readUnreadNotificationCount(db,scope),/Invalid alert session/);
  await assert.rejects(readUnreadNotificationCount(db,scope),/Invalid alert session/);
  assert.equal(calls,2);
});

test("group fan-out errors leave account-scoped stored alerts readable", async()=>{
 const controller=new AbortController();
 const id='22222222-2222-4222-8222-222222222222';
 const calls=[];
 const db=createClient('https://fixture.supabase.co','key',{auth:{persistSession:false,autoRefreshToken:false},global:{
  fetch:async(input,options)=>{
   calls.push(new URL(String(input)).pathname);
   assert.equal(new Headers(options.headers).get('authorization'),'Bearer fixture-token');
   return calls.length===1 ? Response.json({message:'unavailable'},{status:403}) : Response.json([{id}]);
  },
 }});
 const scope={uid,bearer:'Bearer fixture-token',signal:controller.signal};
 assert.equal(await refreshGroupAlertsForInbox(db,scope),false);
 assert.deepEqual(await readNotifications(db,uid,undefined,scope),[{id}]);
 controller.abort();
 assert.equal(await refreshGroupAlertsForInbox(db,scope),false);
 assert.deepEqual(calls,['/rest/v1/rpc/refresh_my_hoop_group_alerts','/rest/v1/notifications']);
});

test("native push refresh waits for active alert actions and is cleared on account transitions", () => {
 const screen=readFileSync(new URL("../app/notifications.tsx",import.meta.url),"utf8");
 assert.match(screen,/if\(!focused.current\|\|owner.current!==uid\)\{queuedPushRefresh.current=null;return;\}/);
 assert.match(screen,/if\(reading.current===generation.current\|\|marking.current\|\|paging.current\|\|pushLock.current!==null\)return;\s*queuedPushRefresh.current=null;\s*void load\(true\);/);
 assert.match(screen,/paging.current = false; setLoadingOlder\(false\); flushPushRefresh\(\);/);
 assert.match(screen,/marking.current = false; setBusy\(false\); flushPushRefresh\(\);/);
 assert.match(screen,/if\(!navigated\)flushPushRefresh\(\);/);
 assert.match(screen,/queuedPushRefresh\.current=null;owner\.current = null;/);
 assert.match(screen,/verifiedAlertSession\(supabase,signal,previousOwner \?\? undefined\)/);
 assert.match(screen,/AppState.addEventListener\("change"/);
});


test("the fullscreen HoopFeed header keeps the same accessible bell as Home", () => {
  const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
  const dashboard=readFileSync(new URL("../app/dashboard.tsx",import.meta.url),"utf8");
  const bell=readFileSync(new URL("../components/AlertBell.tsx",import.meta.url),"utf8");
  const badge=readFileSync(new URL("../src/native/NativeAlertsBadge.tsx",import.meta.url),"utf8");
  const feedHeader=readFileSync(new URL("../components/FeedReadingHeader.tsx",import.meta.url),"utf8");
  assert.match(feed,/timelineFullScreen\?<FeedReadingHeader/);
  assert.match(feedHeader,/<AlertBell ink=\{ink\}/);
  assert.match(dashboard,/<AlertBell\b/);
  assert.match(bell,/pathname:"\/notifications",params:{tab:"activity"}/);
  assert.match(bell,/count>0\?<View testID="header-unread-alert-count"/);
  assert.match(badge,/void refresh\(\);\s*const periodic=visible\?setInterval\(\(\)=>\{if\(Date\.now\(\)-activeSince>=30_000\)void refresh\(\);\},30_000\):null/);
  assert.match(badge,/if\(shouldRefreshOnForeground\(event,owner\)\)void refresh\(\);/);
  assert.match(badge,/if\(!active\|\|!visible\|\|\(AppState\.currentState!=="active"&&AppState\.currentState!==null\)\)return;/);
  assert.match(badge,/foreground\.remove\(\)/);
  assert.match(badge,/result\?\.owner===owner&&!offline\?result.count:0/);
});


import {careerFollowing} from "../../../lib/fan-career/client.ts";
import {nativeDestination} from "../src/native/deepLinks.ts";
test("career notice opens only the fan career following workspace",()=>{
 assert.equal(notificationPath({target_type:"fan_career",target_id:uid}),"/account/career-following");
 assert.equal(notificationPath({target_type:"fan_career",target_id:uid},"web"),"/team-hub#career-following");
 assert.equal(notificationPath({target_type:"fan_career",target_id:"bad"}),null);
 assert.equal(nativeDestination("/team-hub#career-following"),"/account/career-following");
});
test("career tracking binds exact owner and strips unexpected data",async()=>{
 const target="22222222-2222-4222-8222-222222222222";
 const rows=[{player_id:target,display_name:"Player",team_name:"Club",available:true,private_data:"discard"}];
 let call;
 const db=createClient("https://fixture.supabase.co","key",{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async(input,options)=>{call={url:new URL(String(input)),options};return Response.json(rows);}}});
 db.auth.getSession=async()=>({data:{session:{user:{id:uid},access_token:"fixture"}},error:null});
 db.auth.getUser=async()=>({data:{user:{id:uid}},error:null});
 const signal=new AbortController().signal;
 assert.deepEqual(await careerFollowing(db,uid,{action:"follow",username:" @Player "},signal),[{player_id:target,display_name:"Player",team_name:"Club",available:true}]);
 assert.equal(call.url.pathname,"/rest/v1/rpc/fan_career_execute");
 assert.deepEqual(JSON.parse(call.options.body),{p_action:"follow",p_username:"player",p_player:null});
 rows[0].available=false;
 await assert.rejects(careerFollowing(db,uid,{action:"list"},signal));
 rows[0].available=true;
 await assert.rejects(careerFollowing(db,uid,{action:"unfollow",playerId:target},signal));
});
