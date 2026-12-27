import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {runInNewContext} from "node:vm";
const screen=readFileSync(new URL("../app/notifications.tsx",import.meta.url),"utf8");
const source=screen.slice(screen.indexOf("  async function markAll()"),screen.indexOf("  async function updatePush("));
const ownerId="owner",item={id:"item",target_type:"feed_post",read_at:null};
function fixture({late=false,failed=false,preferenceInFlight=false}={}){
 const events=[],generation={current:1},owner={current:ownerId},pushLock={current:preferenceInFlight?1:null};
 let rows=[item],total=5,writes=0;
 const run=runInNewContext(stripTypeScriptTypes(source)+"\n({markAll,openNotice})",{
  Error,generation,owner,reading:{current:null},marking:{current:false},paging:{current:false},pushLock,failed:false,offline:false,
  setBusy:()=>{},setError:value=>{if(value)events.push(["error",value]);},setRows:update=>{rows=update(rows);},setTotalUnread:value=>{total=value;},
  requireOnline:async()=>{},withAlertDeadline:async task=>task(new AbortController().signal),verifiedAlertSession:async()=>({}),supabase:{},
  markNotificationsRead:async()=>{writes++;if(failed)throw Error("unconfirmed");if(late){generation.current++;owner.current=null;}return {ids:["item"],readAt:"2026-12-20"};},
  refreshUnread:(...args)=>{events.push(["screenCount",...args]);},publishAlertsBadge:(...args)=>{events.push(["badge",...args]);},
  flushPushRefresh:()=>{},notificationPath:()=>"/feed?post=item",privateNativeGroupNotificationsEnabled:true,
  nativeDestination:path=>path,haptic:()=>{},router:{push:path=>events.push(["navigate",path])}
 });
 return {...run,events,pushLock,get rows(){return rows;},get total(){return total;},get writes(){return writes;}};
}
test("confirmed unread navigation hands the count to the persistent badge before leaving",async()=>{
 const f=fixture();await f.openNotice(item);
 assert.deepEqual(f.events,[["badge",ownerId],["navigate","/feed?post=item"]]);
 assert.equal(f.rows[0].read_at,"2026-12-20");assert.equal(f.total,null);
});
test("a late mark-all or row receipt invalidates only its original owner's badge without changing the new screen",async()=>{
 for(const all of [true,false]){
  const f=fixture({late:true});if(all)await f.markAll();else await f.openNotice(item);
  assert.deepEqual(f.events,[["badge",ownerId]]);assert.equal(f.rows[0].read_at,null);
 }
});
test("staying on Alerts obtains an exact count; unconfirmed and private group navigation do not claim a read",async()=>{
 const f=fixture();await f.openNotice(item,false);
 assert.deepEqual(f.events,[["screenCount",ownerId,1,true]]);
 const all=fixture();await all.markAll();assert.deepEqual(all.events,[["screenCount",ownerId,1,true]]);
 const bad=fixture({failed:true});await bad.openNotice(item);
 assert.deepEqual(bad.events,[["error","unconfirmed"]]);assert.equal(bad.rows[0].read_at,null);
 const group=fixture();await group.openNotice({...item,target_type:"private_group_event"});assert.deepEqual(group.events,[["navigate","/feed?post=item"]]);
 const read=fixture();await read.openNotice({...item,read_at:"existing"});assert.deepEqual(read.events,[["navigate","/feed?post=item"]]);
});
test("an in-flight preference mutation blocks mark-all and notice navigation until the same inbox lock is released",async()=>{
 for(const all of [true,false]){
  const f=fixture({preferenceInFlight:true});
  if(all)await f.markAll();else await f.openNotice(item);
  assert.equal(f.writes,0);assert.deepEqual(f.events,[]);assert.equal(f.rows[0].read_at,null);assert.equal(f.total,5);
  assert.equal(f.pushLock.current,1);
  f.pushLock.current=null;
  if(all)await f.markAll();else await f.openNotice(item);
  assert.equal(f.writes,1);assert.equal(f.rows[0].read_at,"2026-12-20");assert.equal(f.total,null);
  assert.deepEqual(f.events,all?[["screenCount",ownerId,1,true]]:[["badge",ownerId],["navigate","/feed?post=item"]]);
 }
});
const refreshSource=screen.slice(screen.indexOf("  const refreshUnread=useCallback"),screen.indexOf("  const load = useCallback"));
test("exact unread refresh still validates the session and invalidates after confirmed-read blur or failure",async()=>{
 for(const mode of ["current","blur","switched","failed","normalFailure"]){
  const events=[],generation={current:1},focused={current:true},owner={current:ownerId};
  const refresh=runInNewContext(stripTypeScriptTypes(refreshSource)+"\nrefreshUnread",{
   useCallback:fn=>fn,generation,focused,owner,unreadRevision:{current:0},
   withAlertDeadline:task=>task(new AbortController().signal),verifiedAlertSession:async()=>({bearer:"Bearer token"}),
   readUnreadNotificationCount:async()=>{if(mode==="blur"){focused.current=false;generation.current++;}if(mode==="failed"||mode==="normalFailure")throw Error("unavailable");return 4;},
   supabase:{auth:{getSession:async()=>({data:{session:{user:{id:mode==="switched"?"other":ownerId},access_token:"token"}},error:null})}},
   publishAlertsBadge:(...args)=>events.push(["badge",...args]),setTotalUnread:value=>events.push(["total",value])
  });
  await refresh(ownerId,1,mode!=="normalFailure");
  const expected=mode==="current"?[["total",4],["badge",ownerId,4]]:mode==="blur"?[["badge",ownerId]]:mode==="normalFailure"?[["total",null]]:[["total",null],["badge",ownerId]];
  assert.deepEqual(events,expected);
 }
});
test("repeated active notifications do not restart a healthy focused inbox",()=>{
 const start=screen.indexOf("    let previousAppState=AppState.currentState;");
 const end=screen.indexOf("    return () => { foreground.remove()",start);
 let handler,refreshes=0;const queuedPushRefresh={current:null};
 runInNewContext(stripTypeScriptTypes(screen.slice(start,end)),{
  AppState:{currentState:"active",addEventListener:(_event,fn)=>{handler=fn;return {remove(){}};}},
  owner:{current:ownerId},queuedPushRefresh,flushPushRefresh:()=>refreshes++,
 });
 handler("active");handler("active");assert.equal(refreshes,0);
 handler("inactive");handler("background");handler("active");handler("active");
 assert.equal(refreshes,1);assert.equal(queuedPushRefresh.current,ownerId);
});
