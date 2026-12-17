import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHoopCamPreviewLifetime} from "../src/native/hoopCamPreviewLifetime.ts";
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test("camera editor serializes native players and waits until release to delete media",async()=>{
 const life=createHoopCamPreviewLifetime(),events=[];
 let settle;
 const replace=new Promise(resolve=>{settle=resolve;});
 const first=life.run("clip-a",async detached=>{events.push("open-a");await replace;await detached;events.push("release-a");});
 const second=life.run("clip-b",async detached=>{events.push("open-b");await detached;events.push("release-b");});
 await tick();
 life.discard("clip-a",()=>events.push("delete-a"));first.detach();
 await tick();
 assert.deepEqual(events,["open-a"]);
 settle();await first.result;await tick();
 assert.deepEqual(events,["open-a","release-a","delete-a","open-b"]);
 second.detach();await second.result;
 assert.equal(events.at(-1),"release-b");
});
test("file disposal waits for active export and cleanup is idempotent",()=>{
 const life=createHoopCamPreviewLifetime(),events=[];
 const exportDone=life.hold("clip"),previewDone=life.hold("clip");
 life.discard("clip",()=>events.push("delete"));
 life.discard("clip",()=>events.push("duplicate"));
 previewDone();previewDone();assert.deepEqual(events,[]);
 exportDone();exportDone();assert.deepEqual(events,["delete"]);
});
test("a failed native setup does not poison the next preview lease",async()=>{
 const life=createHoopCamPreviewLifetime();
 const first=life.run("bad",async()=>{throw Error("setup");});
 const second=life.run("good",async()=>23);
 await assert.rejects(first.result,/setup/);
 assert.equal(await second.result,23);
});
test("HoopCam tools reuse the single canvas and same-owner return remains guarded",()=>{
 const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
 const route=read("../app/account/highlight-camera.tsx");
 const screen=read("../components/PrivateVideoCapture.tsx");
 const preview=read("../components/HoopCamVideoPreview.tsx");
 const publisher=read("../components/HoopCamFeedPublisher.tsx");
 for(const mode of ["Drawing","Text","Spotlight"]){
  const source=read("../components/HoopCam"+mode+"Editor.tsx");
  assert.match(source,/return renderStudio/);
  assert.doesNotMatch(source,/VideoView|FeedVideo|useVideoPlayer/);
 }
 assert.equal(screen.match(/<HoopCamVideoPreview\b/g)?.length,1);
 assert.match(preview,/await player\.replaceAsync\(uri\)/);
 assert.match(preview,/await detached;[\s\S]+player\.release\(\)/);
 assert.match(publisher,/release=hoopCamPreviewLifetime\.hold\(receipt\.uri\)/);
 assert.match(screen,/if\(!accessVerified\)return/);
 assert.match(screen,/stageFeedCameraReceipt\(owner,id\)/);
 assert.match(screen,/fromFeed&&router\.canGoBack\(\)\)router.back\(\)/);
 assert.match(route,/fromFeed=\{fromFeed==="1"\}/);
});
