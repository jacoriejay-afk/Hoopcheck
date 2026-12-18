import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import sharp from "sharp";
import {prepareCommentAttachment} from "../lib/server/comment-media-intake.ts";
import {commitPreparedCommentAttachment,processPrivateCommentAttachmentCleanup} from "../lib/server/comment-media-private-worker.ts";
const u=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const owner=u(1),objectId=u(2),leaseId=u(3),commentId=u(4),parent=u(5),request=u(6),post=u(7);
const ready=()=>new AbortController().signal;
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const expectedKey=owner+"/comments/"+objectId+".jpg";
async function artifact(text="Great pass."){
 const prep=await prepareCommentAttachment({postId:post,parentId:parent,requestId:request,text,kind:"photo",
  bytes:await sharp({create:{width:24,height:24,channels:3,background:"#fa510c"}}).jpeg().toBuffer()},
 {authorize:async()=>owner,admit:async()=>"admitted",reviewText:async()=>"clear",reviewFrame:async()=>"clear"},ready());
 assert.equal(prep.status,"prepared");return prep.value;
}
function fixture(){
 let journal=null,stored=null,uploadCalls=0,commitCalls=0,beforeCalls=0;
 const worker={
  authorize:async scope=>scope.postId===post&&scope.parentId===parent?owner:null,
  claim:async identity=>{
   if(journal&&(journal.submissionDigest!==identity.submissionDigest||journal.mediaDigest!==identity.mediaDigest))return {status:"conflict"};
   if(journal)return journal.commentId?{status:"committed",...journal}:{status:"in-progress"};
   journal={...identity,objectId,leaseId};
   return {status:"claimed",claim:journal};
  },
  putPrivate:async file=>{
   uploadCalls++;
   assert.equal(file.key,expectedKey);assert.equal(file.upsert,false);assert.equal(file.contentType,"image/jpeg");
   stored={key:file.key,version:"fixture-v1",sha256:hash(file.bytes)};
   return stored;
  },
  commit:async(claim,comment,receipt)=>{
   commitCalls++;
   assert.equal(claim.owner,owner);assert.equal(claim.postId,post);assert.equal(claim.parentId,parent);
   assert.equal(claim.leaseId,leaseId);assert.equal(receipt.sha256,claim.mediaDigest);
   assert.deepEqual(receipt,stored);assert.equal(comment.text,"Great pass.");
   assert.equal("bytes" in comment,false);
   journal={...journal,commentId};return commentId;
  },
  closeBeforeUpload:async()=>{beforeCalls++;journal=null;},
 };
 return {worker,stats:()=>({uploadCalls,commitCalls,beforeCalls})};
}

test("canonical private bytes and exact journal commit are once-only; conflicting retry does not upload",async()=>{
 const a=await artifact(),f=fixture();
 for(let i=0;i<2;i++)assert.deepEqual(await commitPreparedCommentAttachment(a,f.worker,ready()),{status:"committed",commentId});
 assert.deepEqual(await commitPreparedCommentAttachment(await artifact("Nice pass."),f.worker,ready()),{status:"conflict"});
 assert.deepEqual(f.stats(),{uploadCalls:1,commitCalls:1,beforeCalls:0});
});
test("a lookalike or mutated prepared result can never invoke the worker",async()=>{
 const a=await artifact(),never=async()=>assert.fail("untrusted artifact reached worker"),fake={authorize:never};
 assert.deepEqual(await commitPreparedCommentAttachment({...a},fake,ready()),{status:"denied"});
 a.bytes.fill(0);
 assert.deepEqual(await commitPreparedCommentAttachment(a,fake,ready()),{status:"denied"});
});
test("partial or ambiguous upload/commit remains pending and never triggers a second upload",async()=>{
 const a=await artifact(),f=fixture();
 const ambiguous={...f.worker,commit:async()=>{throw Error("lost acknowledgement");}};
 assert.deepEqual(await commitPreparedCommentAttachment(a,ambiguous,ready()),{status:"pending"});
 assert.deepEqual(await commitPreparedCommentAttachment(a,ambiguous,ready()),{status:"pending"});
 assert.deepEqual(f.stats(),{uploadCalls:1,commitCalls:0,beforeCalls:0});
});
test("revocation before upload closes empty claim; revocation after upload leaves it fenced",async()=>{
 const a=await artifact();
 for(const revokedOn of [2,3]){
  let checks=0;const f=fixture();
  const worker={...f.worker,authorize:async()=>++checks>=revokedOn?null:owner};
  assert.deepEqual(await commitPreparedCommentAttachment(a,worker,ready()),{status:revokedOn===2?"denied":"pending"});
  assert.deepEqual(f.stats(),{uploadCalls:revokedOn===2?0:1,commitCalls:0,beforeCalls:revokedOn===2?1:0});
 }
});
test("storage receipt must prove the exact private path/version and bytes",async()=>{
 const a=await artifact();
 for(const corrupt of [{key:"/some-other/object"},{version:""},{sha256:"0".repeat(64)}]){
  const f=fixture();
  assert.deepEqual(await commitPreparedCommentAttachment(a,{...f.worker,putPrivate:async file=>({...await f.worker.putPrivate(file),...corrupt})},ready()),{status:"pending"});
  assert.deepEqual(f.stats(),{uploadCalls:1,commitCalls:0,beforeCalls:0});
 }
});
test("cleanup needs an exclusive, definitively closed lease and settles only a matched deletion",async()=>{
 const candidate={owner,objectId,leaseId,contentType:"image/jpeg",expectedVersion:"fixture-v1",expectedDigest:"a".repeat(64),settledFence:true};
 let removed=0,settled=0;
 const backend={
  take:async()=>candidate,
  removeExact:async(key,version,digest)=>{removed++;assert.equal(key,expectedKey);assert.equal(version,candidate.expectedVersion);assert.equal(digest,candidate.expectedDigest);return "removed";},
  settle:async lease=>{settled++;assert.strictEqual(lease,candidate);return true;},
 };
 assert.equal(await processPrivateCommentAttachmentCleanup({...backend,take:async()=>null}),"idle");
 assert.equal(await processPrivateCommentAttachmentCleanup({...backend,take:async()=>({...candidate,settledFence:false})}),"deferred");
 assert.equal(await processPrivateCommentAttachmentCleanup({...backend,removeExact:async()=>"mismatch"}),"deferred");
 assert.equal(await processPrivateCommentAttachmentCleanup(backend),"finished");
 assert.equal(removed,1);assert.equal(settled,1);
});
