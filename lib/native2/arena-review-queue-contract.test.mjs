import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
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

test("queue evidence mirrors review windows without disclosing issuer or account identifiers",async()=>{
 const source=read("./arena-evidence-window.ts");
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const {arenaEvidenceInWindow}=await import("data:text/javascript;base64,"+Buffer.from(compiled).toString("base64"));
 const check="2026-12-04T18:00:00Z",now=Date.parse("2026-12-04T21:00:00Z");
 const game={scheduled_at:check,started_at:null,ends_at:"2026-12-04T20:30:00Z"};
 assert.equal(arenaEvidenceInWindow("2026-12-04T17:00:00Z",check,game,now),true);
 assert.equal(arenaEvidenceInWindow(game.ends_at,check,game,now),true);
 for(const at of ["2026-12-04T16:59:59Z","2026-12-04T20:30:01Z","2026-12-04T22:00:00Z","bad",null])assert.equal(arenaEvidenceInWindow(at,check,game,now),false);
 assert.equal(arenaEvidenceInWindow(check,check,{...game,scheduled_at:null,started_at:check},now),true);
 assert.equal(arenaEvidenceInWindow(check,check,{...game,scheduled_at:null,started_at:null},now),false);
 assert.equal(arenaEvidenceInWindow(check,"bad",game,now),false);
 assert.equal(arenaEvidenceInWindow(check,check,null,now),false);
 assert.equal(arenaEvidenceInWindow(check,check,game,NaN),false);
 const route=read("../../app/api/native2/arena-review-queue/route.ts");
 assert.ok(route.includes('.eq("enabled",true).in("id",issuerIds)'));
 assert.ok(route.includes('.in("attestation_id",attestationIds)'));
 assert.ok(route.includes('issuerVenues.get(a.issuer_id)===row.venue_id&&!consumed.has(a.id)'));
 assert.ok(route.includes('.map(a=>({id:a.id,observedAt:a.observed_at}))'));
});
