import test from "node:test";
import assert from "node:assert/strict";
import {hoopCamPoint,encodeHoopCamDrawing,validateHoopCamEdit} from "../src/native/hoopCamEdit.ts";
test("drawing encodes bounded normalized strokes",()=>{
 const stroke={color:"orange",points:[{x:0,y:0},{x:500,y:1000}]};
 assert.deepEqual(hoopCamPoint(100,300,200,300),{x:500,y:1000});
 assert.deepEqual(hoopCamPoint(-10,400,200,300),{x:0,y:1000});
 assert.deepEqual(encodeHoopCamDrawing([stroke]),["orange:0,0;500,1000"]);
 assert.deepEqual(validateHoopCamEdit({preset:"none",caption:"",drawing:[stroke]}).drawing,[stroke]);
 for(const value of [[{...stroke,color:"bad"}],[{...stroke,points:[{x:NaN,y:0},{x:0,y:0}]}],Array(13).fill(stroke),[{...stroke,points:Array(81).fill({x:0,y:0})}]])assert.throws(()=>encodeHoopCamDrawing(value));
});
