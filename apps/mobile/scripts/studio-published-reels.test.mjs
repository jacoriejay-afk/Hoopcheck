import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {studioPublishedReels,studioReelReadOutcome} from "../src/native/studioPublishedReels.ts";
import {reelViewerText,reelViewerCopy} from "../../../lib/mobile-copy/reel-viewer-copy.ts";
const post=(id,authorId,createdAt)=>({id,authorId,createdAt,caption:"",source:{url:"private-playback-fixture"}});
const catalog={configured:true,posts:[post("old","owner","2026-12-17"),post("new","owner","2026-12-18"),post("other","stranger","2026-12-19")]};
test("catalog shelf shows only owner and newest first, preserving genuine zero but no fabricated count",()=>{
 const rows=studioPublishedReels(catalog,"owner",[{post_id:"old",checks_count:0},{post_id:"other",checks_count:12},{post_id:"new",checks_count:-1}]);
 assert.deepEqual(rows.map(row=>[row.id,row.checks]),[["new",null],["old",0]]);
 assert.ok(rows.every(row=>!Object.hasOwn(row,"source")));
 assert.deepEqual(studioPublishedReels({...catalog,configured:false},"owner"),[]);
});
test("publication proof and sharing stay on existing gates, same account and exact Reel",()=>{
 const source=readFileSync(new URL("../components/CreatorPublishedReels.tsx",import.meta.url),"utf8");
 assert.match(source,/active&&!offline&&canEnterNativeReels\(canRead\)/);
 assert.match(source,/readNativeReelCatalog\(supabase,origin,owner,controller.signal,current,firstPartyJsonFetch\)/);
 assert.match(source,/fresh&&row.status==="Published"&&allowed/);
 assert.match(source,/router.push\(\{pathname:"\/reels",params:\{post:row.id\}\}\)/);
 assert.match(source,/setItemAsync[\s\S]*?JSON.stringify\(\{owner,time:Date.now\(\),rows\}\)/);
 assert.match(source,/\.map\(\(\{id,status\}\)=>\(\{id,status\}\)\)/);
 assert.match(source,/readFeedChecks\(supabase,own\.map/);
 assert.doesNotMatch(source,/\.rpc\(|\.from\(|playbackUrl|publiclyVisible|approvedHighlightCollection/);
});


test("paused catalog with successful receipt read is unavailable, not a confirmed empty grid",()=>{
 const paused={status:"fulfilled",value:{configured:false,posts:[]}};
 const ready={status:"fulfilled",value:{configured:true,posts:[]}};
 assert.deepEqual(studioReelReadOutcome(true,paused,"fulfilled"),{playbackPaused:true,complete:false});
 assert.deepEqual(studioReelReadOutcome(true,paused,"rejected"),{playbackPaused:true,complete:false});
 assert.deepEqual(studioReelReadOutcome(true,ready,"fulfilled"),{playbackPaused:false,complete:true});
 assert.deepEqual(studioReelReadOutcome(true,ready,"rejected"),{playbackPaused:false,complete:false});
 assert.deepEqual(studioReelReadOutcome(true,{status:"rejected",reason:Error("offline")},"fulfilled"),{playbackPaused:false,complete:false});
 assert.deepEqual(studioReelReadOutcome(false,{status:"fulfilled",value:null},"fulfilled"),{playbackPaused:false,complete:true});
 for(const language of Object.keys(reelViewerCopy))assert.ok(reelViewerText(language,"unavailable").trim());
 assert.equal(reelViewerText("en","unavailable"),"HoopReels playback is currently unavailable.");
 const source=readFileSync(new URL("../components/CreatorPublishedReels.tsx",import.meta.url),"utf8");
 assert.match(source,/if\(outcome.playbackPaused\)setPausedScope\(readScope\)/);
 assert.match(source,/if\(outcome.complete\)setSettledScope\(readScope\)/);
 assert.match(source,/playbackPaused=pausedScope===readScope/);
 assert.match(source,/Published"\?allowed&&!playbackPaused:canManage/);
 assert.match(source,/trueEmpty=[^;]+&&!playbackPaused/);
 assert.match(source,/visible.length===0&&!playbackPaused/);
 assert.match(source,/reelViewerText\(language,"unavailable"\)/);
 assert.match(source,/rows:\[\.\.\.published,\.\.\.receiptRows.filter/);
 assert.match(source,/active&&fresh&&canManage&&shelf.sources\?\.map/);
 assert.match(source,/inspect=fresh&&row.status!=="Published"&&canManage/);
});
