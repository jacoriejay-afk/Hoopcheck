import test from "node:test";
import assert from "node:assert/strict";
import {validateHoopCamEdit,HOOPCAM_PRESETS,hoopCamTitle} from "../src/native/hoopCamEdit.ts";
import {readFileSync} from "node:fs";
test("HoopCam permits only bounded basketball preset and caption inputs",()=>{
 for(const caption of ["Azərbaycan 🏀","العربية","日本語","e\u0301"])assert.equal(validateHoopCamEdit({preset:"none",caption}).caption,caption);
 assert.throws(()=>validateHoopCamEdit({preset:"none",caption:"\u0000"}));
 for(const preset of HOOPCAM_PRESETS){assert.deepEqual(validateHoopCamEdit({preset:preset.id,caption:"#23 | 24 PTS"}),{preset:preset.id,caption:"#23 | 24 PTS"});assert.equal(hoopCamTitle(preset.id),preset.title);}
 for(const input of [{preset:"constructor",caption:""},{preset:"none",caption:"a".repeat(41)},{preset:"training",caption:"a\nb"},{preset:"none",caption:null}])assert.throws(()=>validateHoopCamEdit(input));
});
test("native edited output must attest to selected title and still use private branded export",()=>{
 const bridge=readFileSync(new URL("../src/native/highlightExport.ts",import.meta.url),"utf8");
 assert.match(bridge,/details.editPreset!==edit.preset\|\|details.editCaption!==edit.caption/);
 assert.match(bridge,/parseHighlightRenderReceipt/);
 assert.match(bridge,/trustedReceipts.set\(receipt,owner\)/);
});

import {hoopCamStickerFrame,HOOPCAM_PREVIEW_TINTS,HOOPCAM_CANVAS} from "../src/native/hoopCamEdit.ts";
test("sticker preview uses export canvas and tint definitions",()=>{assert.deepEqual(HOOPCAM_CANVAS,{width:720,height:1280});for(const [position,y] of Object.entries({upper:260,middle:598,lower:936}))assert.deepEqual(hoopCamStickerFrame(position),{x:192,y,width:336,height:84});assert.equal(HOOPCAM_PREVIEW_TINTS.original,"transparent");const studio=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");assert.ok(studio.includes('!branded?<HoopCamPreviewLayers')&&studio.includes('filter={filter} sticker={sticker} drawing={activeTool===\"drawing\"?[]:drawing} floatingText={floatingText}'));});

test("editor overlays reuse the one compositable HoopCam preview and match export geometry",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const video=read("components/HoopCamVideoPreview.tsx"),layer=read("components/HoopCamPreviewLayers.tsx"),studio=read("components/PrivateVideoCapture.tsx");
 assert.ok(video.includes('Platform.OS==="android"&&editing?"textureView":"surfaceView"')&&video.includes('allowsFullscreen={!editing}')&&video.includes('allowsPictureInPicture={false}'));
 assert.equal(studio.match(/<HoopCamVideoPreview\b/g)?.length,1);
 assert.ok(studio.includes('editing={!branded}')&&studio.includes('preset={preset} caption={caption}')&&layer.includes('left:32*scale,top:80*scale,width:656*scale,height:140*scale')&&layer.includes('hoopCamTitle(preset)'));
 for(const path of ["HoopCamTextEditor.tsx","HoopCamDrawingEditor.tsx","HoopCamSpotlightEditor.tsx"]){
  const editor=read("components/"+path);
  assert.match(editor,/return renderStudio/);
  assert.doesNotMatch(editor,/FeedVideo|VideoView|useVideoPlayer/);
 }
});
