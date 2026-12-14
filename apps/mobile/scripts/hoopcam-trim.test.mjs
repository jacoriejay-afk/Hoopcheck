import test from "node:test";
import assert from "node:assert/strict";
import {parseHoopCamTrim,validateHoopCamEdit} from "../src/native/hoopCamEdit.ts";
import {parseHighlightRenderReceipt,HIGHLIGHT_BRAND_REVISION} from "../src/native/highlightExportPolicy.ts";
test("trim inputs support fractional seconds and reject unsafe ranges",()=>{
 assert.equal(parseHoopCamTrim("",""),undefined);
 assert.deepEqual(parseHoopCamTrim("2.5","12"),{startMs:2500,endMs:12000});
 for(const [a,b] of [["","3"],["2",""],["2","2.1"],["3","2"],["-1","4"],["0","61"],["1e1","20"],["0","NaN"]])assert.throws(()=>parseHoopCamTrim(a,b));
 assert.throws(()=>validateHoopCamEdit({preset:"none",caption:"",trim:{startMs:0,endMs:Infinity}}));
});
test("trim receipt binds exact interval to original duration and two-second branded card",()=>{
 const source="file:///cache/input.mp4",output="file:///cache/result.mp4",trim={startMs:2500,endMs:12000};
 const valid={uri:output,sourceUri:source,brandRevision:HIGHLIGHT_BRAND_REVISION,watermarkApplied:true,endCardApplied:true,width:720,height:1280,durationSeconds:11.5,sourceDurationSeconds:20,sizeBytes:200,contentType:"video/mp4",trimStartMs:2500,trimEndMs:12000};
 assert.deepEqual(parseHighlightRenderReceipt(valid,source,output,trim),valid);
 for(const change of [{durationSeconds:22},{trimStartMs:0},{trimEndMs:11000},{sourceDurationSeconds:11},{watermarkApplied:false}])assert.throws(()=>parseHighlightRenderReceipt({...valid,...change},source,output,trim));
 assert.throws(()=>parseHighlightRenderReceipt(valid,source,output));
});

test("localized decimal keyboards preserve exact trim bounds",()=>{for(const [a,b] of [["2,5","12"],["٢٫٥","١٢"],["۲٫۵","۱۲"],["２．５","１２"]])assert.deepEqual(parseHoopCamTrim(a,b),{startMs:2500,endMs:12000});for(const [a,b] of [["2,5.1","12"],["٢٬٥","١٢"],["２،５","１２"],["−1","12"],["٠","٦١"],["١","١٫٤"],["1 000","12"]])assert.throws(()=>parseHoopCamTrim(a,b));});
