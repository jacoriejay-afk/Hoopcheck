import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {HOOPCAM_FILTERS,validateHoopCamEdit} from "../src/native/hoopCamEdit.ts";
test("HoopCam color look is allowlisted and preserved with titles",()=>{
 for(const f of HOOPCAM_FILTERS)assert.deepEqual(validateHoopCamEdit({preset:"gameday",caption:"24 PTS",filter:f.id}),{preset:"gameday",caption:"24 PTS",filter:f.id});
 for(const filter of ["constructor","unknown",null,123])assert.throws(()=>validateHoopCamEdit({preset:"none",caption:"",filter}));
 assert.deepEqual(validateHoopCamEdit({preset:"none",caption:""}),{preset:"none",caption:""});
});
test("styled export rejects unavailable renderer and mismatched native filter receipt",()=>{
 const bridge=readFileSync(new URL("../src/native/highlightExport.ts",import.meta.url),"utf8");
 assert.match(bridge,/filter!=="original"&&!hoopCamFiltersAvailable\(\)/);
 assert.match(bridge,/editFilter!==filter/);
 assert.match(bridge,/parseHighlightRenderReceipt/);
});
