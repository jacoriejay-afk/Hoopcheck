import {test} from "node:test";
import assert from "node:assert/strict";
import {arenaAttendanceDraft,createArenaShareHandoff,readArenaShareHandoff,ARENA_SHARE_TTL_MS} from "../src/native/arenaShareDraft.ts";
import {createDraftStore} from "../src/native/draftStore.ts";
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",now=1000000;
test("only self-reported attendance creates a draft with clear unverified language",()=>{
 const text=arenaAttendanceDraft({status:"self_reported",gameLabel:"Home vs Away",gameId:other,recordedAt:"2026-12-10",latitude:123});
 assert.match(text,/Self-reported \/ unverified/);assert.match(text,/Home vs Away/);assert.match(text,/not verified by HoopCheck/);
 assert.ok(!text.includes(other));assert.ok(!text.includes("2026-12-10"));assert.ok(!text.includes("123"));
 for(const status of ["verified","pending","rejected",null])assert.equal(arenaAttendanceDraft({status}),null);
});
test("draft removes display-control characters and bounds arbitrary matchup input",()=>{
 const text=arenaAttendanceDraft({status:"self_reported",gameLabel:"Home\n\u202eAway "+"x".repeat(1000)});
 assert.doesNotMatch(text,/\u202e/);assert.ok(text.length<650);
});
test("web handoff is owner-bound and expires after five minutes",()=>{
 const text=arenaAttendanceDraft({status:"self_reported",gameLabel:"Home vs Away"});
 const handoff=createArenaShareHandoff(owner,text,now),raw=JSON.stringify(handoff);
 assert.equal(readArenaShareHandoff(raw,owner,now),text);
 assert.equal(readArenaShareHandoff(raw,other,now),null);
 assert.equal(readArenaShareHandoff(raw,owner,now+ARENA_SHARE_TTL_MS),null);
 assert.equal(readArenaShareHandoff("broken",owner,now),null);
 assert.equal(readArenaShareHandoff(JSON.stringify({...handoff,text:"Verified attendance"}),owner,now),null);
});
test("native feed draft store cannot transfer across accounts",()=>{
 const store=createDraftStore();store.switchUser(owner);
 const text=arenaAttendanceDraft({status:"self_reported"});
 assert.equal(store.write(other,"feed:post:"+other,text),false);
 assert.equal(store.write(owner,"feed:post:"+other,text),false);
 assert.equal(store.write(owner,"feed:post:"+owner,text),true);
 assert.equal(store.read(owner,"feed:post:"+owner),text);
 store.switchUser(other);
 assert.equal(store.read(owner,"feed:post:"+owner),"");
 assert.equal(store.read(other,"feed:post:"+other),"");
});
