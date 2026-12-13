import test from "node:test";
import assert from "node:assert/strict";
import {clampHoopCamTextPoint,validateHoopCamEdit,encodeHoopCamFloatingText} from "../src/native/hoopCamEdit.ts";
test("movable text is bounded and encoded without delimiter ambiguity",()=>{
 const floatingText={text:"#23 | 24 PTS",x:500,y:400,color:"white",size:32};
 assert.deepEqual(clampHoopCamTextPoint(-5,900),{x:250,y:800});
 assert.deepEqual(encodeHoopCamFloatingText(floatingText),["#23 | 24 PTS","500","400","white","32"]);
 assert.deepEqual(validateHoopCamEdit({preset:"none",caption:"",floatingText}).floatingText,floatingText);
 for(const text of ["Azərbaycan 🏀","Ελλάδα","العربية 🏀","日本語","e\u0301"])assert.equal(encodeHoopCamFloatingText({...floatingText,text})[0],text);
 assert.throws(()=>encodeHoopCamFloatingText({...floatingText,text:"bad\u2028text"}));
 assert.throws(()=>encodeHoopCamFloatingText({...floatingText,text:"\ud800"}));
 assert.deepEqual(encodeHoopCamFloatingText({...floatingText,rotation:45}),["#23 | 24 PTS","500","400","white","32","45"]);
 assert.deepEqual(encodeHoopCamFloatingText({...floatingText,rotation:0}),encodeHoopCamFloatingText(floatingText));
 for(const rotation of [-181,181,NaN,1.5])assert.throws(()=>encodeHoopCamFloatingText({...floatingText,rotation}));
 for(const change of [{text:" "},{text:"x".repeat(25)},{text:"bad\ntext"},{x:249},{y:801},{size:99},{color:"bad"}])assert.throws(()=>encodeHoopCamFloatingText({...floatingText,...change}));
});
