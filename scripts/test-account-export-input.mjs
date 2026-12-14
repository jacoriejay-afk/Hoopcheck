import {test} from "node:test";
import assert from "node:assert/strict";
import {readBoundedExportJson} from "../lib/server/account-export-input.ts";
const req=(body,headers={"content-type":"application/json"})=>new Request("https://fixture.invalid",{method:"POST",headers,body,duplex:"half"});
const signal=()=>new AbortController().signal;
test("bounded JSON accepts split UTF-8 and rejects invalid content type and length",async()=>{
 const bytes=new TextEncoder().encode('{"name":"é"}');
 const stream=new ReadableStream({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close();}});
 assert.deepEqual(await readBoundedExportJson(req(stream),signal()),{name:"é"});
 for(const r of [req("{}",{"content-type":"application/jsonx"}),req("{}",{"content-type":"application/json","content-length":"1025"}),req(new Uint8Array([255]))])await assert.rejects(readBoundedExportJson(r,signal()));
});
test("oversized streamed input is cancelled without reading further",async()=>{
 let cancelled=false;
 const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(1025));},cancel(){cancelled=true;}});
 await assert.rejects(readBoundedExportJson(req(stream),signal()));
 assert.equal(cancelled,true);
});
test("aborted stalled body is cancelled and never yields a parsed request",async()=>{
 const ctrl=new AbortController();let cancelled=false;
 const stream=new ReadableStream({cancel(){cancelled=true;}});
 const pending=readBoundedExportJson(req(stream),ctrl.signal);
 ctrl.abort();
 await assert.rejects(pending);
 assert.equal(cancelled,true);
});

test("deletion request uses its own 512-byte budget; export retains 1024",async()=>{
 const {readBoundedAccountJson}=await import("../lib/server/account-export-input.ts");
 const small=JSON.stringify({confirm:"DELETE",mode:"as_soon_as_possible"});
 assert.deepEqual(await readBoundedAccountJson(req(small),signal(),512),JSON.parse(small));
 const large=JSON.stringify({payload:"x".repeat(600)});
 await assert.rejects(readBoundedAccountJson(req(large),signal(),512));
 assert.deepEqual(await readBoundedExportJson(req(large),signal()),JSON.parse(large));
 let cancelled=false;
 const stream=new ReadableStream({cancel(){cancelled=true;}});
 const ctrl=new AbortController();
 const pending=readBoundedAccountJson(req(stream),ctrl.signal,512);
 ctrl.abort();await assert.rejects(pending);assert.equal(cancelled,true);
});
