import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("the existing verified player label uses the active readable text accent",()=>{
 const search=read("../app/search.tsx");
 assert.match(search,/group.kind === "players" && row.player_verified === true \? <Text style=\{\{color:theme.accentText,\.\.\.theme.type.metadata\}\}>\{copy\("Verified player"\)\}/);
 assert.match(search,/backgroundColor:pressed\?theme.accentSurface:theme.surface/);
});
test("web only outlines the focused linked comment with its canonical token",()=>{
 const feed=read("../../../app/feed/page.tsx");
 assert.match(feed,/outline:sharedComment===c.id\?"2px solid var\(--accent\)":undefined/);
});
