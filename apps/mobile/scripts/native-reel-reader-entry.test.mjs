import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canEnterNativeReels} from "../src/native/nativeReelCatalog.ts";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("native Reel watch entry uses only the existing launch switch and confirmed reader entitlement",()=>{
 for(const flag of [false,true])for(const reader of [true,false,undefined])assert.equal(canEnterNativeReels(reader,flag),flag&&reader===true);
 const home=read("components/HomeCourtside.tsx"),explore=read("components/ExploreLinks.tsx"),feed=read("app/feed.tsx");
 assert.doesNotMatch(home,/href:\s*"\/reels"/);
 for(const surface of [explore]) {
  assert.match(surface,/href:\s*"\/reels"/);
  assert.doesNotMatch(surface,/nativeReelSubmissionsEnabled|watchReels/);
 }
 assert.match(explore,/\(!publicOnly \|\| index < 5\)/);
 assert.match(feed,/\["all","following","explore","saved","reels"\] as const\)\.map/);
 assert.match(feed,/nativeCuratedReelsEnabled && uid && focused && blocksVerified/);
});

test("player Reels tab uses caller-scoped published metadata and exact canonical Reel IDs",()=>{
 const profile=read("app/players/[id].tsx"),published=read("components/NativePlayerPublishedHighlights.tsx"),reels=read("app/reels.tsx");
 assert.match(profile,/tab==="Reels"\?canWatchReels/);
 assert.match(profile,/profileTab==="Reels"&&activeScreen&&canWatchReels/);
 assert.match(profile,/account\?\.user\.id===viewerId&&account\.features\.canReadHoopFeed/);
 assert.match(published,/readPlayerHighlights\(\{client:supabase,origin,owner,player:playerId,signal:c.signal/);
 assert.match(published,/pathname:"\/reels",params:\{post:row.id\}/);
 assert.doesNotMatch(published,/hlsUrl|posterUrl|video_url/);
 assert.match(reels,/reelRouteSelection/);
 assert.match(reels,/initialReels requestedReel=\{requested\}/);
 assert.match(reels,/: <ReelsUnavailable \/>/);
 assert.match(reels,/testID="hoopreels-rollout-hold"/);
 assert.doesNotMatch(reels.slice(reels.indexOf("function ReelsUnavailable")),/requested|CuratedReels|readNativeReelCatalog/);
});
