import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {requestProfileWatchlist,alertKeys} from "../src/native/watchlistClient.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const owner="11111111-1111-4111-8111-111111111111",targetId="22222222-2222-4222-8222-222222222222";
const id="33333333-3333-4333-8333-333333333333";
const target={targetType:"team",targetId};
const row={id,...target,follow:true,notify:false,alerts:Object.fromEntries(alertKeys.map(k=>[k,false])),createdAt:"2026-12-14T10:00:00Z"};
function response(url,body){
 const r=Response.json(body);
 Object.defineProperty(r,"url",{value:url}); return r;
}

test("optimistic follow still needs an exact write receipt and matching readback; never auto-replays",async()=>{
 const signal=new AbortController().signal,writes=[];
 const action={kind:"follow-target",...target};
 const run=follow=>requestProfileWatchlist("https://hoopcheck.online","token",action,target,null,signal,async()=>{},async(url,options)=>{
  if(options.method==="POST"){writes.push(options);return response(url,{entry:row});}
  return response(url,{entries:[{...row,follow}]});
 });
 await assert.rejects(run(false));
 assert.equal(writes.length,1);
 assert.equal((await run(true))[0].follow,true);
 const screen=read("../components/NativeWatchButton.tsx");
 assert.match(screen,/const visibleFollow=followIntent\?\?/);
 assert.match(screen,/setEntry\(beforeEntry\);setUnavailable\(true\)/);
 assert.match(screen,/if\(!ready\|\|unavailable\)\{reload\(\);return;\}/);
 assert.match(screen,/setFollowIntent\(null\);setBusy\(false\)/);
});

test("pending group join displays immediately, but cannot grant group channel access",()=>{
 const screen=read("../components/HoopGroupsChannels.tsx");
 assert.match(screen,/setJoinIntent\(spaceId\)/);
 assert.match(screen,/const member=Boolean\(selected&&joined.includes\(selected.id\)\)/);
 assert.match(screen,/const posts=!offline&&member&&channel/);
 const join=screen.slice(screen.indexOf("async function join()"),screen.indexOf("async function runGroupWrite"));
 assert.ok(join.indexOf("await awaitAbortable(()=>setGroupMembership")<join.indexOf("setJoined(current"));
 assert.match(join,/!result.joined\|\|result.spaceId!==spaceId/);
 assert.match(join,/setUnconfirmedJoin\(spaceId\)/);
 assert.match(join,/unconfirmedJoin===selected.id\)return/);
 assert.match(screen,/setUnconfirmedJoin\(current=>current&&spaces.some/);
});

test("prediction selection is provisional and an ambiguous write requires a fresh read before another vote",()=>{
 const screen=read("../components/GamePrediction.tsx");
 assert.ok(screen.indexOf("setPendingPick(teamId)")<screen.indexOf("await pickGameWinner"));
 assert.match(screen,/const visiblePick=data\?\(pendingPick\?\?data.my_pick\):null/);
 assert.match(screen,/needsReadback \|\| data.locked/);
 assert.match(screen,/await verify\(\);\s+const result = await readPrediction/);
 assert.match(screen,/result.my_pick !== teamId/);
 const failure=screen.slice(screen.indexOf("} catch (failure)"),screen.indexOf("    finally { clearTimeout",screen.indexOf("} catch (failure)")));
 assert.match(failure,/setNeedsReadback\(true\);setRevision/);
 assert.doesNotMatch(failure,/setSnapshot\(null\)/);
 assert.match(screen,/setPendingPick\(null\);setBusy\(false\)/);
 assert.match(screen,/data\?\.results\?\s*|data\?\.results \?/);
});
