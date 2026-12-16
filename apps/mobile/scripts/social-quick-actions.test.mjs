import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("feed gestures open existing scoped tools, not new mutation paths",()=>{
 const native=read("../app/feed.tsx"),web=read("../../../app/feed/page.tsx");
 assert.match(native,/onLongPress=\{openPostTools\}/);
 assert.match(native,/viewer\.current\.scope!==scope\|\|!viewer\.current\.canRead/);
 assert.match(native,/setPostMenu\(\{scope,id:post\.id\}\)/);
 assert.match(native,/delayLongPress=\{420\}/);
 assert.match(web,/quickPost!==null&&quickPost\.owner===user\.id&&quickPost\.id===p\.id/);
 assert.match(web,/previous!==null&&previous\.owner===user\.id&&previous\.id===p\.id/);
 assert.match(web,/aria-label="Quick post actions"/);
});
