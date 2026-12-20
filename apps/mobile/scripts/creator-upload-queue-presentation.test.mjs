import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const queue=read("app/account/reel-submissions.tsx");
test("the upload queue accurately separates making a source, local drafts, and held processing",()=>{
 assert.match(queue,/prepare a Reel source now\. Video processing is paused; saved Reel drafts stay on this device/);
 assert.match(queue,/<Button disabled=\{busy\|\|draftBusy\}[^\n]+>Record or choose a Reel source video<\/Button>/);
 assert.match(queue,/<Button secondary disabled=\{!canRead\|\|busy\|\|creating\}[^\n]+Load my videos/);
 assert.match(queue,/Reel drafts: one per account on this device/);
 assert.match(read("components/CreatorReelDraftShelf.tsx"),/HoopCam drafts: up to five per account on this device/);
});
test("consent is a single announced checkbox separated from the statement, and is still required",()=>{
 assert.equal(queue.match(/accessibilityRole="checkbox"/g)?.length,1);
 assert.match(queue,/I have permission to share this video and its audio/);
 assert.match(queue,/accessibilityState=\{\{checked:consent,disabled:busy\}\}/);
 assert.match(queue,/op.action==="submit"&&\(!consent\|\|!canCreate\)/);
 assert.match(queue,/disabled=\{busy\|\|!consent\|\|!canCreate/);
});
test("the single queue collection is non-recycled and each validated source has a stable normalized key",()=>{
 assert.equal(queue.match(/visibleRows\?\.map/g)?.length,1);
 assert.match(queue,/<ScrollView style=\{\{flex:1,backgroundColor:t.background\}\}/);
 assert.match(queue,/key=\{"reel-source:"\+r.post_id.toLowerCase\(\)\}/);
 assert.doesNotMatch(queue,/FlatList|SectionList/);
});
