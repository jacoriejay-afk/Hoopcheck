import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {appendGroupPostAccent,appendGroupPostMarker,groupPostMarkers} from "../apps/mobile/src/native/groupPostAccents.mjs";
const source=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("plain text options preserve the authored text and 1,200 UTF-16 cap",()=>{
 assert.equal(appendGroupPostAccent("Pro Hooper","🏀"),"Pro Hooper 🏀");
 assert.equal(appendGroupPostMarker("Pro Hooper","bullet"),"Pro Hooper\n• ");
 assert.equal(appendGroupPostMarker("Pro Hooper\n","divider"),"Pro Hooper\n—\n");
 assert.equal(appendGroupPostMarker("Pro Hooper\n• ","bullet"),"Pro Hooper\n• ");
 assert.equal(appendGroupPostMarker("","divider"),"");
 assert.equal(appendGroupPostMarker("Pro Hooper","<img>"),"Pro Hooper");
 for(const {id} of groupPostMarkers){
  assert.equal(appendGroupPostMarker("x".repeat(1197),id).length,1200);
  assert.equal(appendGroupPostMarker("x".repeat(1198),id),"x".repeat(1198));
 }
});
test("both actual composers use the current scoped draft without changing the submission path",()=>{
 const web=source("../app/hoopgroups/page.tsx"),native=source("../apps/mobile/components/HoopGroupsChannels.tsx"),options=source("../components/HoopGroupTextOptions.tsx");
 assert.match(web,/<form className="hc-hoopgroups-compose"/);
 assert.match(web,/HoopGroupTextOptions key=\{scope\?\?channel\.id\} draft=\{draft\} disabled=\{busy\|\|!backendReady\} onChange=\{setDraft\}/);
 assert.match(native,/composerVisible&&channel/);assert.match(native,/appendGroupPostMarker\(draft,item\.id\)/);
 assert.match(native,/disabled=\{!canCompose\|\|next===draft\}/);
 assert.match(options,/type="button"/);
 assert.doesNotMatch(options,/dangerouslySetInnerHTML|fetch\(|type="file"|\.storage|\.rpc\(/);
 for(const code of [web,native])assert.match(code,/isLegacyGifOnlyReply\(draft\)/);
});
