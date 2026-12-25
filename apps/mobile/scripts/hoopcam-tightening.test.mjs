import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {HOOPCAM_HINT_CAPTURES,readHoopCamHintCount,recordHoopCamHintCapture} from "../src/native/hoopCamHintPolicy.ts";
import {hoopCamTighteningText} from "../../../lib/mobile-copy/hoopcam-tightening-copy.ts";
const a="12345678-1234-1234-1234-123456789abc",b="22345678-1234-1234-1234-123456789abc";
test("hint counts are owner-specific, serialized, capped and never store media",async()=>{
 const values=new Map(),store={getItem:async key=>values.get(key)??null,setItem:async(key,value)=>values.set(key,value)};
 assert.equal(await readHoopCamHintCount(store,a),0);
 assert.deepEqual(await Promise.all([1,2,3,4].map(()=>recordHoopCamHintCapture(store,a))),[1,2,3,3]);
 assert.equal(await readHoopCamHintCount(store,a),HOOPCAM_HINT_CAPTURES);
 assert.equal(await readHoopCamHintCount(store,b),0);
 assert.equal(await readHoopCamHintCount(store,undefined),3);
 assert.equal(values.size,1);
 assert.equal(await readHoopCamHintCount({getItem:async()=>{throw Error("offline")}},a),3);
});
test("all 19 locales supply tightening labels",()=>{
 for(const lang of ["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"])
  for(const key of ["more","zoomReset","audience","followersStory","communityStory","externalShare","edit","storyReview","feedDestination","reelSourceDestination"])
   assert.ok(hoopCamTighteningText(lang,key));
});
test("capture preview has no still-progress copy; gesture and direct upload fences remain",()=>{
 const camera=readFileSync(new URL("../components/HoopCheckCamera.native.tsx",import.meta.url),"utf8");
 const route=readFileSync(new URL("../app/account/highlight-camera.tsx",import.meta.url),"utf8");
 const capture=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(camera,/ct\("capturingPhoto"\)/);
 assert.match(camera,/animateShutter=\{!reduceCameraMotion\}/);
 assert.match(camera,/delayLongPress=\{180\}/);
 assert.match(camera,/markCapture\(\)/);
 assert.match(route,/upload==="1"&&capture==="1"&&reelDraft==="1"/);
 assert.match(capture,/attemptedUpload.current=true;void anyFromGallery\(\)/);
 assert.match(capture,/!accessVerified\|\|!routeFocused\|\|!foreground/);
});
test("photo shelf restoration uses the existing owner-scoped draft, never camera or remote publication",()=>{
 const route=readFileSync(new URL("../app/account/highlight-camera.tsx",import.meta.url),"utf8");
 const capture=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
 assert.match(route,/validPhoto=photoDraft==="1"&&fromFeed===undefined&&story===undefined&&draft===undefined&&draftId===undefined&&reelDraft===undefined&&upload===undefined&&capture===undefined/);
 assert.match(capture,/attemptedPhotoResume.current=true;void photoDraftAction\("restore"\)/);
 assert.match(capture,/await restorePrivatePhotoDraft\(owner,valid\)/);
 assert.match(capture,/setPhoto\(restored.photo\);setPhotoCaption\(restored.caption\)/);
});
