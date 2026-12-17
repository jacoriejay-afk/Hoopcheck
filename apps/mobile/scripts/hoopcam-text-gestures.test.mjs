import test from "node:test";
import assert from "node:assert/strict";
import {hoopCamTwoFingerEdit} from "../src/native/hoopCamTextGesture.ts";
import {validateHoopCamFloatingText} from "../src/native/hoopCamEdit.ts";

test("pinch size and angle snap to valid native export properties",()=>{
 const origin=[{x:0,y:0},{x:14,y:0}];
 const resized=hoopCamTwoFingerEdit(origin,[{x:0,y:0},{x:0,y:28}],32,0,true);
 assert.deepEqual(resized,{size:40,rotation:90});
 assert.deepEqual(validateHoopCamFloatingText({text:"🏀",x:500,y:500,color:"white",...resized}),{text:"🏀",x:500,y:500,color:"white",size:40,rotation:90});
 const legacy=hoopCamTwoFingerEdit(origin,[{x:0,y:0},{x:0,y:14}],32,0,false);
 assert.deepEqual(legacy,{size:32});
 const small=hoopCamTwoFingerEdit([{x:0,y:0},{x:40,y:0}],[{x:0,y:0},{x:20,y:0}],40,0,true);
 assert.deepEqual(small,{size:24,rotation:0});
});
test("ambiguous or invalid touch coordinates do not change the draft",()=>{
 assert.equal(hoopCamTwoFingerEdit([{x:0,y:0},{x:2,y:0}],[{x:0,y:0},{x:0,y:80}],32,0,true),null);
 assert.equal(hoopCamTwoFingerEdit([{x:0,y:0},{x:15,y:0}],[{x:0,y:0},{x:NaN,y:80}],32,0,true),null);
});
