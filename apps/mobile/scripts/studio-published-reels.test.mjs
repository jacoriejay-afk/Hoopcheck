import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {studioPublishedReels} from "../src/native/studioPublishedReels.ts";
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

