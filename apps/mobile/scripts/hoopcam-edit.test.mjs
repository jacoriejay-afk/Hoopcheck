import test from "node:test";
import assert from "node:assert/strict";
import {validateHoopCamEdit,HOOPCAM_PRESETS,hoopCamTitle} from "../src/native/hoopCamEdit.ts";
import {readFileSync} from "node:fs";
test("HoopCam permits only bounded basketball preset and caption inputs",()=>{
 for(const preset of HOOPCAM_PRESETS){assert.deepEqual(validateHoopCamEdit({preset:preset.id,caption:"#23 | 24 PTS"}),{preset:preset.id,caption:"#23 | 24 PTS"});assert.equal(hoopCamTitle(preset.id),preset.title);}
 for(const input of [{preset:"constructor",caption:""},{preset:"none",caption:"a".repeat(41)},{preset:"training",caption:"a\nb"},{preset:"none",caption:null}])assert.throws(()=>validateHoopCamEdit(input));
});
test("native edited output must attest to selected title and still use private branded export",()=>{
 const bridge=readFileSync(new URL("../src/native/highlightExport.ts",import.meta.url),"utf8");
 assert.match(bridge,/details.editPreset!==edit.preset\|\|details.editCaption!==edit.caption/);
 assert.match(bridge,/parseHighlightRenderReceipt/);
 assert.match(bridge,/trustedReceipts.set\(receipt,owner\)/);
});
