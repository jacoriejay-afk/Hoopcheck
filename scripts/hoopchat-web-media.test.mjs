import assert from "node:assert/strict";
import {test} from "node:test";
import {approvedChatWebMedia,downloadChatWebMedia} from "../lib/hoopchat-web-media.ts";

const thread="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const id="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const row={id,request_id:thread,attachment_kind:"image",attachment_mime:"image/png",attachment_size_bytes:3,
  moderation_status:"approved",attachment_path:thread+"/"+id+".png"};
const media=approvedChatWebMedia(thread,row);
const setup={origin:"https://auth.example.com",publicKey:"public",token:"session",media,signal:new AbortController().signal};

test("approved attachment metadata stays bound to thread, message, size and media kind",()=>{
  assert.equal(media.path,row.attachment_path);
  assert.equal(approvedChatWebMedia(id,row),null);
  assert.equal(approvedChatWebMedia(thread,{...row,attachment_path:thread+"/"+thread+".png"}),null);
  assert.equal(approvedChatWebMedia(thread,{...row,attachment_kind:"voice"}),null);
  assert.equal(approvedChatWebMedia(thread,{...row,attachment_size_bytes:26_214_401}),null);
  for(const moderation_status of ["queued","pending","rejected","removed"]){
    assert.equal(approvedChatWebMedia(thread,{...row,moderation_status}),null);
  }
});

test("downloads only the private authenticated object with no redirects, credentials or cache",async()=>{
  let calls=0;
  const blob=await downloadChatWebMedia({...setup,fetcher:async(url,options)=>{
    calls++;
    assert.equal(url.href,"https://auth.example.com/storage/v1/object/hoopchat-attachments/"+media.path);
    assert.equal(options.credentials,"omit");
    assert.equal(options.redirect,"error");
    assert.equal(options.cache,"no-store");
    assert.equal(options.headers.Authorization,"Bearer session");
    return new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"image/png"}});
  }});
  assert.equal(calls,1);
  assert.equal(blob.type,"image/png");
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())],[1,2,3]);
});

test("refuses truncated, oversized or wrong-type bytes and blocked object access",async()=>{
  for(const [status,mime,bytes] of [[200,"image/png",[1]],[200,"image/png",[1,2,3,4]],[200,"text/html",[1,2,3]],[403,"image/png",[1,2,3]]]){
    await assert.rejects(downloadChatWebMedia({...setup,fetcher:async()=>new Response(Uint8Array.from(bytes),{status,headers:{"Content-Type":mime}})}));
  }
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(downloadChatWebMedia({...setup,signal:controller.signal,fetcher:async()=>assert.fail("aborted request reached transport")}));
});


test("private web attachment reads verify the current server identity before downloading",async()=>{
 const {readFileSync}=await import("node:fs");
 const source=readFileSync(new URL("../components/HoopChatWebMedia.tsx",import.meta.url),"utf8");
 assert.ok(source.indexOf("supabase.auth.getUser(token)")<source.indexOf("const result=await downloadChatWebMedia"));
 assert.match(source,/verified\.data\.user\?\.id!==userId/);
 assert.match(source,/current\.data\.session\.access_token!==token/);
});
