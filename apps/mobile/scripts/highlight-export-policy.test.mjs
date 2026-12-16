import assert from "node:assert/strict";
import {test} from "node:test";
import {highlightExportAllowed,parseHighlightRenderReceipt,HIGHLIGHT_BRAND_REVISION} from "../src/native/highlightExportPolicy.ts";
const scope={purpose:"highlight",role:"player",paidMembership:true,platform:"ios",releaseEnabled:true,consent:true,rendererAvailable:true};
const source="file:///cache/raw.mov",output="file:///cache/branded.mp4";
const valid={uri:output,sourceUri:source,brandRevision:HIGHLIGHT_BRAND_REVISION,watermarkApplied:true,endCardApplied:true,width:720,height:1280,durationSeconds:3,sourceDurationSeconds:1,sizeBytes:300,contentType:"video/mp4"};
test("only consented paid highlight capture with native renderer and release approval is eligible",()=>{
 assert.equal(highlightExportAllowed(scope),true);assert.equal(highlightExportAllowed({...scope,platform:"android"}),true);
 assert.equal(highlightExportAllowed({...scope,role:"fan"}),true);
 for(const change of [{purpose:"verification"},{role:"unknown"},{paidMembership:false},{platform:"web"},{releaseEnabled:false},{consent:false},{rendererAvailable:false}])assert.equal(highlightExportAllowed({...scope,...change}),false);
});
test("export receipts reject raw paths, missing branding, invalid media and excessive duration",()=>{
 assert.deepEqual(parseHighlightRenderReceipt(valid,source,output),valid);
 for(const change of [{uri:source},{sourceUri:"other"},{brandRevision:"old"},{watermarkApplied:false},{endCardApplied:false},{width:360},{durationSeconds:1},{sourceDurationSeconds:61},{sizeBytes:52428801},{contentType:"video/quicktime"}])assert.throws(()=>parseHighlightRenderReceipt({...valid,...change},source,output));
 assert.throws(()=>parseHighlightRenderReceipt(valid,source,source));
});
