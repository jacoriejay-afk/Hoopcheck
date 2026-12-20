import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {studioCachedRows,studioReceipt,studioStatusLifetime} from "../src/native/studioGrid.ts";
const id="a81c9a25-c450-4200-9121-42ac4ae5a84d",owner="owner",now=1720000000000;
const receipt={post_id:id,state:"pending_review",caption:"example",created_at:"2026-12-20"};
test("only submitted or catalog-proven Reel statuses render; approval alone is not Published",()=>{
 assert.equal(studioReceipt({...receipt,state:"eligible"}),null);
 assert.deepEqual(studioReceipt({...receipt,progress:"publication_eligible"}),{id,status:"Paused"});
 assert.deepEqual(studioReceipt({...receipt,progress:"rejected"}),{id,status:"Rejected"});
});
test("offline status snapshots are owner-bound, expiring, deduped, and expose no media or caption",()=>{
 const same={owner,time:now-1,rows:[{id,status:"Published",poster:"secret",caption:"private"}]};
 assert.deepEqual(studioCachedRows(same,owner,now),[{id,status:"Published"}]);
 assert.deepEqual(studioCachedRows(same,"another",now),[]);
 assert.deepEqual(studioCachedRows({...same,time:now-studioStatusLifetime-1},owner,now),[]);
 assert.deepEqual(studioCachedRows({...same,rows:[...same.rows,...same.rows]},owner,now),[]);
});
test("Studio draft Post is fail-closed, including the earlier draft editor",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const gate=read("../components/ReelDraftPublishGate.tsx");
 assert.match(gate,/accessibilityRole="checkbox"/);
 assert.match(gate,/<Button disabled>Post<\/Button>/);
 assert.doesNotMatch(gate,/fetch|upload|onPress=.*Post/);
 assert.match(read("../components/MediaPostComposer.tsx"),/async function publish\(\) \{\s*if\(localReelDraftOnly\)return;/);
});
