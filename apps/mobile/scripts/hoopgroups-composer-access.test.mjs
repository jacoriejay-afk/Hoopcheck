import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {appendGroupPostAccent,groupPostAccents} from "../src/native/groupPostAccents.mjs";

test("post accents are bounded plain text and preserve drafts",()=>{
 assert.equal(appendGroupPostAccent("Go HoopCheck","🏀"),"Go HoopCheck 🏀");
 assert.equal(appendGroupPostAccent("كرة السلة\n","🔥"),"كرة السلة\n🔥");
 assert.equal(appendGroupPostAccent("","🙌"),"🙌");
 assert.equal(appendGroupPostAccent("x".repeat(1197),"🏀").length,1200);
 assert.equal(appendGroupPostAccent("x".repeat(1198),"🏀").length,1198);
 assert.equal(appendGroupPostAccent("keep this","<img>"),"keep this");
 assert.equal(groupPostAccents.length,3);
});

test("both mobile group entry points keep the guarded composer and pending submission",()=>{
 const source=path=>readFileSync(new URL(path,import.meta.url),"utf8");
 const channels=source("../components/HoopGroupsChannels.tsx");
 assert.match(source("../app/hoopgroups/[slug].tsx"),/export \{ default \} from "..\/hoopgroups"/);
 assert.match(source("../app/hoopgroups.tsx"),/<HoopGroupsChannels\b/);
 assert.match(channels,/composerVisible=Boolean\(selected&&member&&channel&&/);
 assert.match(channels,/<\/View>}\/>\{composerVisible&&channel\?<View testID="hoopgroups-composer"/);
 assert.match(channels,/accessibilityState=\{\{expanded:accentChannel===channel.id,disabled:!canCompose\}\}/);
 assert.match(channels,/onPress=\{\(\)=>\{setDraft\(next\);setAccentChannel\(null\);\}\}/);
 assert.match(channels,/onPress=\{\(\)=>void send\(\)\}.*Submit for review/);
 assert.match(source("../src/native/hoopGroupsSend.ts"),/\.insert\(\{id,channel_id:channel,author_id:owner,body,moderation_status:"pending"/);
});
