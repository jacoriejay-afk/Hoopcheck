import {test} from "node:test";
import assert from "node:assert/strict";
import {parseArenaExport,parseArenaDeleted,arenaExportText} from "../src/native/arenaPrivacy.ts";
const id="11111111-1111-4111-8111-111111111111",next="22222222-2222-4222-8222-222222222222";
const row={gameId:id,recordedAt:"2026-12-10T00:00:00Z",status:"self_reported"};
const envelope={mode:"self_reported",records:[row],hasMore:false,nextCursor:null};
test("export strips extra fields and preserves only personal unverified record data",()=>{
 const page=parseArenaExport({...envelope,records:[{...row,owner:"private",latitude:123}]});
 assert.deepEqual(page.records,[row]);assert.ok(!arenaExportText(page).includes("latitude"));
});
test("invalid status, cursor, ordering, duplicate, or excessive pages fail closed",()=>{
 for(const value of [{...envelope,records:[{...row,status:"verified"}]},{...envelope,records:[row,row]},{...envelope,hasMore:true,nextCursor:id},{...envelope,nextCursor:id},{...envelope,records:Array(101).fill(row)}])assert.throws(()=>parseArenaExport(value));
 assert.throws(()=>parseArenaExport(envelope,next));
});
test("deletion receipt does not accept negative, fractional or multi-record single deletion",()=>{
 assert.equal(parseArenaDeleted({mode:"self_reported",deleted:0},true),0);
 assert.equal(parseArenaDeleted({mode:"self_reported",deleted:3},false),3);
 for(const deleted of [-1,1.5,2,"1"])assert.throws(()=>parseArenaDeleted({mode:"self_reported",deleted},true));
});
