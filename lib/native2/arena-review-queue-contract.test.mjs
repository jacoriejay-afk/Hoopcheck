import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("Arena admin queue remains default off, bounded, caller-scoped and private",()=>{
 const route=read("../../app/api/native2/arena-review-queue/route.ts");
 assert.match(route,/NATIVE2_ARENA_REVIEW_ENABLED!=="true"/);
 assert.match(route,/native2MediaSessionAllowed\(scoped,token!,reviewer\)/);
 assert.match(route,/role.data==="admin"/);
 assert.match(route,/\.neq\("user_id",reviewer.id\)/);
 assert.match(route,/\.limit\(25\)/);assert.match(route,/\.limit\(10\)/);
 assert.match(route,/if\(!await allowed\(\)\)return fail\(403\);\s+return NextResponse.json/);
 assert.doesNotMatch(route,/\.insert\(|\.update\(|\.delete\(|event_digest|source_reference/);
});
test("Reviewer explicitly selects imported evidence and confirms before decision",()=>{
 const ui=read("../../components/ArenaAttendanceReview.tsx"),page=read("../../app/admin/verification/page.tsx");
 assert.match(page,/NEXT_PUBLIC_NATIVE2_ARENA_REVIEW_ENABLED === "true"/);
 assert.match(ui,/!confirmed\[row.checkinId\]/);
 assert.match(ui,/row.attestations.some\(a=>a.id===attestation\)/);
 assert.match(ui,/bound.current\?\.token!==binding.token/);
 assert.match(ui,/result.status!==decision/);
 assert.match(ui,/Refresh before retrying/);
 assert.doesNotMatch(ui,/\.insert\(|\.update\(|\.upsert\(|\.rpc\(/);
});
