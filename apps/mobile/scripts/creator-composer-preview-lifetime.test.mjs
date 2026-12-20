import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {createHoopCamPreviewLifetime} from "../src/native/hoopCamPreviewLifetime.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("native media review and cover picker never attach their two clip players together",()=>{
 const source=read("../components/MediaPostComposer.tsx");
 assert.match(source,/const choosingCover=Boolean\(video&&coverOpenUri===video.uri\)/);
 assert.match(source,/enabled && !busy && !choosingCover \? Platform\.OS==="web"\?<FeedVideo[\s\S]*?<HoopCamVideoPreview key=\{video.uri\}/);
 assert.match(source,/onExpandedChange=\{open=>setCoverOpenUri\(open\?video.uri:null\)\}/);
 assert.match(source,/useEffect\(\(\)=>\{setCoverOpenUri\(null\);\},\[video\?\.uri\]\)/);
 const picker=read("../components/ReelCoverPicker.tsx");
 assert.match(picker,/props\.onExpandedChange\?\.\(!open\)/);
});

test("changing from normal preview to frame picker waits for source replacement and detach",async()=>{
 const lifetime=createHoopCamPreviewLifetime(),events=[];
 let finish;
 const replacing=new Promise(resolve=>{finish=resolve;});
 const first=lifetime.run("file:///clip.mp4",async detached=>{
  events.push("preview-loading");await replacing;await detached;events.push("preview-released");
 });
 const second=lifetime.run("file:///clip.mp4",async detached=>{
  events.push("cover-opened");await detached;events.push("cover-released");
 });
 await Promise.resolve();
 first.detach();
 await Promise.resolve();
 assert.deepEqual(events,["preview-loading"]);
 finish();second.detach();
 await Promise.all([first.result,second.result]);
 assert.deepEqual(events,["preview-loading","preview-released","cover-opened","cover-released"]);
});

test("native property reads during preview callbacks are inside error guards",()=>{
 const source=read("../components/HoopCamVideoPreview.tsx");
 assert.match(source,/const report=\(\)=>\{\s*if\(!bound\(\)\)return;\s*try\{\s*const duration=player.duration,current=player.currentTime/);
 assert.match(source,/if\(!bound\(\)\|\|!Number.isFinite\(seconds\)\)return;\s*try\{const duration=player.duration/);
 assert.match(source,/if\(handedToView\)await detached;[\s\S]*player.release\(\)/);
});
