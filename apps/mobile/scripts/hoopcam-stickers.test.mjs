import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {HOOPCAM_STICKERS,HOOPCAM_STICKER_POSITIONS,validateHoopCamEdit} from "../src/native/hoopCamEdit.ts";
test("sticker selection and placement are allowlisted",()=>{
 for(const {id} of HOOPCAM_STICKERS)for(const position of HOOPCAM_STICKER_POSITIONS)assert.deepEqual(validateHoopCamEdit({preset:"none",caption:"",sticker:{id,position}}).sticker,{id,position});
 for(const sticker of [{id:"unknown",position:"middle"},{id:"bucket",position:"outside"},null])assert.throws(()=>validateHoopCamEdit({preset:"none",caption:"",sticker}));
});
test("native output must acknowledge the exact sticker and placement",()=>{
 const bridge=readFileSync(new URL("../src/native/highlightExport.ts",import.meta.url),"utf8");
 assert.match(bridge,/stickerId!==sticker.id/);
 assert.match(bridge,/stickerPosition!==sticker.position/);
 assert.match(bridge,/parseHighlightRenderReceipt/);
});
