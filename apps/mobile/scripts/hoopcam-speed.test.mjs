import test from "node:test";
import assert from "node:assert/strict";
import {HOOPCAM_SPEEDS,validateHoopCamEdit} from "../src/native/hoopCamEdit.ts";
import {parseHighlightRenderReceipt,HIGHLIGHT_BRAND_REVISION} from "../src/native/highlightExportPolicy.ts";
test("speed presets are bounded and prevent overly long trimmed footage",()=>{
 for(const speed of HOOPCAM_SPEEDS)assert.equal(validateHoopCamEdit({preset:"none",caption:"",speed}).speed,speed);
 for(const speed of [0,25,NaN,Infinity,300,"50"])assert.throws(()=>validateHoopCamEdit({preset:"none",caption:"",speed}));
 assert.throws(()=>validateHoopCamEdit({preset:"none",caption:"",speed:50,trim:{startMs:0,endMs:31000}}));
 assert.equal(validateHoopCamEdit({preset:"none",caption:"",speed:50,trim:{startMs:0,endMs:30000}}).speed,50);
});
test("retimed output must match speed, selected duration and unchanged end card",()=>{
 const source="file:///cache/source.mp4",output="file:///cache/export.mp4",trim={startMs:1000,endMs:6000};
 const raw={uri:output,sourceUri:source,brandRevision:HIGHLIGHT_BRAND_REVISION,watermarkApplied:true,endCardApplied:true,width:720,height:1280,durationSeconds:12,sourceDurationSeconds:10,sizeBytes:200,contentType:"video/mp4",trimStartMs:1000,trimEndMs:6000,editSpeed:50};
 assert.deepEqual(parseHighlightRenderReceipt(raw,source,output,trim,50),raw);
 for(const change of [{editSpeed:100},{durationSeconds:7},{trimEndMs:5000},{sourceDurationSeconds:4},{endCardApplied:false}])assert.throws(()=>parseHighlightRenderReceipt({...raw,...change},source,output,trim,50));
 assert.throws(()=>parseHighlightRenderReceipt({...raw,sourceDurationSeconds:40,durationSeconds:82},source,output,undefined,50));
});
