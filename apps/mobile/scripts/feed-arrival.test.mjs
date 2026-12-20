import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {createClient} from "@supabase/supabase-js";
import {hasNewFeedArrival,watchFeedArrival} from "../src/native/feedArrival.ts";
import {readFeedArrival} from "../src/native/feedClient.ts";
import {feedArrivalLabel} from "../../../lib/mobile-copy/feed-arrival-copy.ts";
import {feedInteractionCopy} from "../../../lib/mobile-copy/feed-interaction-copy.ts";

const shown={id:"1",author_id:"peer",created_at:"2026-12-01T00:00:01Z"};
const fresh={...shown,id:"2",created_at:"2026-12-01T00:00:02Z"};
test("detects genuinely newer unseen posts only, not owner or blocked posts",()=>{
  assert.equal(hasNewFeedArrival([fresh],[shown],"self",[]),true);
  assert.equal(hasNewFeedArrival([shown],[shown],"self",[]),false);
  assert.equal(hasNewFeedArrival([{...fresh,author_id:"self"}],[shown],"self",[]),false);
  assert.equal(hasNewFeedArrival([fresh],[shown],"self",["peer"]),false);
  assert.equal(hasNewFeedArrival([{...shown,id:"3"}],[shown],"self",[]),true);
  assert.equal(hasNewFeedArrival([{...shown,id:"0"}],[shown],"self",[]),false);
  assert.equal(hasNewFeedArrival([fresh],[],"self",[]),true);
});
test("runs serially and aborts/discards an in-flight check on scope close",async({mock})=>{
  mock.timers.enable({apis:["setTimeout"]});
  let finish,signal,loads=0,updates=0;
  const close=watchFeedArrival(value=>{signal=value;loads++;return new Promise(resolve=>finish=resolve);},()=>updates++,10);
  mock.timers.tick(10);mock.timers.tick(100);
  assert.equal(loads,1);
  close();assert.equal(signal.aborted,true);
  finish(true);await Promise.resolve();mock.timers.tick(500);
  assert.equal(updates,0);assert.equal(loads,1);
});
test("optional read failures do not publish and next serial check recovers",async({mock})=>{
  mock.timers.enable({apis:["setTimeout"]});
  let loads=0;const updates=[];
  const close=watchFeedArrival(async()=>{if(++loads===1)throw Error("offline");return true;},value=>updates.push(value),10);
  mock.timers.tick(10);await Promise.resolve();
  assert.deepEqual(updates,[]);
  mock.timers.tick(10);await Promise.resolve();
  assert.deepEqual(updates,[true]);close();
});
test("arrival read reuses viewer bearer, metadata projection, approved and archive constraints",async()=>{
  const owner="11111111-1111-4111-8111-111111111111";
  const author_id="22222222-2222-4222-8222-222222222222";
  const id="33333333-3333-4333-8333-333333333333";
  const calls=[];
  const db=createClient("https://fixture.supabase.co","test",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(input,init)=>{
    const url=new URL(input);calls.push([url,init.headers.get("Authorization")]);
    return Response.json(url.pathname.endsWith("feed_posts")?[{id,author_id,created_at:fresh.created_at,expires_at:null}]:[{post_id:id}]);
  }}});
  db.auth.getSession=async()=>({data:{session:{user:{id:owner},access_token:"fixture-viewer"}},error:null});
  assert.deepEqual(await readFeedArrival(db,owner),[]);
  assert.ok(calls.every(([,header])=>header==="Bearer fixture-viewer"));
  assert.equal(calls[0][0].searchParams.get("select"),"id,author_id,created_at,expires_at");
  assert.equal(calls[0][0].searchParams.get("status"),"eq.approved");
  assert.equal(calls[0][0].searchParams.get("post_kind"),"neq.story");
  assert.equal(calls[1][0].searchParams.get("user_id"),"eq."+owner);
  assert.equal(calls.length,2);
  await assert.rejects(()=>readFeedArrival(db,author_id),/Sign in again/);
  assert.equal(calls.length,2);
});
test("visible notice is in its own layout rail and scrolling is explicitly user-triggered",()=>{
  const screen=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
  assert.match(screen,/newPosts&&canShowFeedNotices\?<Animated\.View[^\n]*paddingBottom:noticeDockClearance/);
  assert.doesNotMatch(screen,/newPosts&&canShowFeedNotices\?<Animated\.View[^\n]*position:"absolute"/);
  assert.match(screen,/onPress=\{\(\)=>\{arrivalSelection\.current=\{scope,known:new Set\(displayPosts\.map\(post=>post\.id\)\)\};feedList.current\?\.scrollToOffset\(\{offset:0,animated:false\}\);void refreshFeed\(\);\}\}/);
  assert.match(screen,/useFeedArrival\(uid,scope,canRead&&blocksVerified&&!reels&&!exploring&&!savedOnly&&!following&&!linkedId/);
  for(const locale of Object.keys(feedInteractionCopy).filter(key=>key!=="en")) assert.notEqual(feedArrivalLabel(locale),"New posts");
});
