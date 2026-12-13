import test from "node:test";
import assert from "node:assert/strict";
import {encodeHoopCamSpotlight,hoopCamSpotlightAt,validateHoopCamEdit} from "../src/native/hoopCamEdit.ts";
test("spotlight interpolates three bounded player marks",()=>{
 const spotlight=[{x:100,y:200},{x:500,y:600},{x:900,y:800}];
 assert.deepEqual(encodeHoopCamSpotlight(spotlight),["100,200","500,600","900,800"]);
 assert.deepEqual(hoopCamSpotlightAt(spotlight,.25),{x:300,y:400});
 assert.deepEqual(hoopCamSpotlightAt(spotlight,.75),{x:700,y:700});
 assert.deepEqual(hoopCamSpotlightAt(spotlight,1),spotlight[2]);
 assert.throws(()=>encodeHoopCamSpotlight([{x:0,y:0}]));
 assert.throws(()=>validateHoopCamEdit({preset:"none",caption:"",spotlight,speed:50}));
 assert.throws(()=>validateHoopCamEdit({preset:"none",caption:"",spotlight,trim:{startMs:0,endMs:1000}}));
});
