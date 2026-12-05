import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readConversationPage,refreshConversationPage} from '../src/native/hoopChatHistory.ts';
const req='11111111-1111-4111-8111-111111111111', sender='22222222-2222-4222-8222-222222222222';
const row={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',request_id:req,sender_id:sender,body:'hello',created_at:'2026-11-25T00:00:00.123456+00:00'};
function mock(data,error=null){const query={select(){return this},eq(){return this},order(){return this},limit(){return this},or(){return this},setHeader(){return this},async abortSignal(){return {data,error}}};return {from(){return query}}}
const call=(data,structured=false)=>readConversationPage(mock(data),req,new AbortController().signal,undefined,'Bearer fixture',structured);
for(const [name,data,structured] of [
 ['null response',null,false],['foreign request',[row,{...row,request_id:sender}],false],['null row',[row,null],false],['malformed id',[{...row,id:'bad'}],false],['invalid sender',[{...row,sender_id:'bad'}],false],['invalid body',[{...row,body:null}],false],['invalid timestamp',[{...row,created_at:'bad'}],false],['duplicate id',[row,row],false],['case-variant duplicate',[row,{...row,id:row.id.toUpperCase()}],false],['missing reply',[row],true],['invalid reply',[{...row,reply_to_id:'bad'}],true],['self reply',[{...row,reply_to_id:row.id}],true],['too many rows',Array(51).fill(row),false]
])test('reject '+name,async()=>{await assert.rejects(call(data,structured),/Invalid conversation history/)});
test('valid empty response remains empty',async()=>assert.deepEqual(await call([]),[]));
test('valid legacy page preserves allowlisted data',async()=>assert.deepEqual(await call([{...row,unexpected_private_field:'not returned'}]),[row]));
test('valid structured response preserves exact reply',async()=>{const replied={...row,reply_to_id:sender};assert.deepEqual(await call([replied],true),[replied]);assert.deepEqual(await call([{...row,reply_to_id:null}],true),[{...row,reply_to_id:null}])});
test('history refresh preserves contiguous page merge',()=>{const rows=Array.from({length:102},(_,i)=>({...row,id:String(i)}));assert.deepEqual(refreshConversationPage(rows.slice(1,52),rows.slice(0,50)),rows.slice(0,52))});
