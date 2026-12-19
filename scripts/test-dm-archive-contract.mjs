import test from "node:test";
import assert from "node:assert/strict";
import {dmArchiveThread,dmArchiveMessage} from "../lib/hoopchat/dm1-contract.ts";
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",thread="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",at="2026-12-18T10:00:00Z";
test("archive accepts only verified summary rows",()=>{
 const row={conversation_id:thread,last_message_at:at,message_count:2};
 assert.deepEqual(dmArchiveThread(row),{id:thread,last_message_at:at,message_count:2});
 assert.throws(()=>dmArchiveThread({...row,peer_id:other}));
 assert.throws(()=>dmArchiveThread({...row,message_count:0}));
});
test("sent-message archive rejects received messages, wrong threads and unexpected identities",()=>{
 const row={id,conversation_id:thread,sender_id:owner,body:"Own sent text",created_at:at};
 assert.deepEqual(dmArchiveMessage(row,owner,thread),row);
 assert.throws(()=>dmArchiveMessage({...row,sender_id:other},owner,thread));
 assert.throws(()=>dmArchiveMessage({...row,conversation_id:other},owner,thread));
 assert.throws(()=>dmArchiveMessage({...row,peer_id:other},owner,thread));
});
