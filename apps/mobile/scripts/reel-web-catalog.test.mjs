import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const viewer=readFileSync(new URL("../../../app/reels/ReelsViewer.tsx",import.meta.url),"utf8");
test("website uses only the reviewed signed catalog and never raw HoopFeed videos",()=>{
 assert.match(viewer,/readNativeReelCatalog\(supabase,window.location.origin,id,c.signal,current,fetch,true\)/);
 assert.doesNotMatch(viewer,/HoopFeedPrivateMedia|\.from\("feed_posts"\)|post\.video_url/);
 assert.match(viewer,/src=\{reel\.source\.hlsUrl\}/);
 assert.match(viewer,/deadline>authorizationTime&&shouldPlaySignedReel/);
 assert.match(viewer,/reel\.source\.expiresAt-Date\.now\(\)-90000/);
 assert.match(viewer,/node\.removeAttribute\("src"\)/);
 assert.match(viewer,/setAuthorizationTime\(now\)/);
 assert.match(viewer,/visibilitychange/);
 assert.match(viewer,/onAuthStateChange/);
});
