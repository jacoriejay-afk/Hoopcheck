import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("full-screen composer preserves consent and acknowledgement boundary",()=>{
 const feed=read("../app/feed.tsx"),picker=read("../components/FeedDraftTagPicker.tsx"),panel=read("../components/IdentityTagPanel.tsx");
 assert.match(feed,/key=\{"composer:"\+uid\}/);assert.match(feed,/selected:selectedTags.owner===uid/);assert.match(feed,/initialTargets=\{tagPanel.selected\}/);
 assert.match(picker,/blockedIds.includes\(id\)/);assert.match(picker,/items.length>=5/);assert.doesNotMatch(picker,/identityTagRequest|\.rpc\(/);
 assert.match(panel,/Players selected before posting/);assert.match(panel,/action:"create"/);
 assert.match(feed,/composerBusy\|\|mediaSelected/);
});
