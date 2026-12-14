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

import {validHoopCamOverlayText,cleanHoopCamOverlayText,legacyHoopCamOverlayText} from "../src/native/hoopCamEdit.ts";
import {readFileSync} from "node:fs";
test("bounded international overlays preserve original strings and receipts",()=>{
 for(const text of ["Əli 🏀","Ελλάδα","Україна","العربية 23","עברית 23","中文 日本語","e\u0301","👩🏽‍💻","İstanbul"]){assert.equal(cleanHoopCamOverlayText(text,true),text);assert.ok(validHoopCamOverlayText(text,24));assert.equal(validateHoopCamEdit({preset:"none",caption:text}).caption,text);assert.equal(encodeHoopCamFloatingText({text,x:500,y:400,color:"white",size:32})[0],text);}
 for(const text of ["a\n","a\u0000","a\u0085","a\u202e","a\u2066","a\ufeff","\ud800","🏀".repeat(13)])assert.equal(validHoopCamOverlayText(text,24),false);
 assert.equal(cleanHoopCamOverlayText("A🏀B",false),"AB");assert.equal(legacyHoopCamOverlayText("🏀"),false);assert.equal(validHoopCamOverlayText("🏀".repeat(12),24),true);
});
test("native capability and complex shaping are wired on both platforms; legacy bridge fails closed",()=>{const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");const bridge=read("src/native/highlightExport.ts");assert.match(bridge,/supportsUnicodeOverlay\?\.\(\)===true/);assert.match(bridge,/!hoopCamUnicodeAvailable\(\).*legacyHoopCamOverlayText/);const swift=read("modules/hoopcheck-highlight-renderer/ios/HoopcheckHighlightRendererModule.swift");assert.ok(swift.includes('Function("supportsUnicodeOverlay")')&&swift.includes("UIGraphicsImageRenderer")&&swift.includes("value.utf16.count <= limit")&&swift.includes("baseWritingDirection = .natural"));const kotlin=read("modules/hoopcheck-highlight-renderer/android/src/main/java/expo/modules/hoopcheckhighlightrenderer/HoopcheckHighlightRendererModule.kt");assert.ok(kotlin.includes('Function("supportsUnicodeOverlay")')&&kotlin.includes("StaticLayout.Builder")&&kotlin.includes("FIRSTSTRONG_LTR")&&kotlin.includes("validOverlayText(caption, 40)"));});

import {rotateHoopCamText,HOOPCAM_TEXT_ROTATIONS} from "../src/native/hoopCamEdit.ts";
test("rotation uses bounded steps and preserves the five-field legacy receipt",()=>{const text={text:"Əli 🏀",x:500,y:400,color:"white",size:32};assert.equal(encodeHoopCamFloatingText(text).length,5);assert.equal(encodeHoopCamFloatingText({...text,rotation:0}).length,5);for(const r of HOOPCAM_TEXT_ROTATIONS.slice(1))assert.deepEqual(encodeHoopCamFloatingText({...text,rotation:r}),[text.text,"500","400","white","32",String(r)]);for(const r of [181,314,360,NaN,Infinity,"90"])assert.throws(()=>encodeHoopCamFloatingText({...text,rotation:r}));assert.deepEqual(encodeHoopCamFloatingText({...text,rotation:-45}),[text.text,"500","400","white","32","-45"]);assert.equal(rotateHoopCamText(315,1),0);assert.equal(rotateHoopCamText(0,-1),315);const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");assert.match(read("src/native/highlightExport.ts"),/rotation&&!hoopCamRotationAvailable\(\)/);assert.ok(read("modules/hoopcheck-highlight-renderer/ios/HoopcheckHighlightRendererModule.swift").includes('Function("supportsRotatedOverlay")'));assert.ok(read("modules/hoopcheck-highlight-renderer/android/src/main/java/expo/modules/hoopcheckhighlightrenderer/HoopcheckHighlightRendererModule.kt").includes("canvas.rotate("));});

import {hoopCamTextFrame} from "../src/native/hoopCamEdit.ts";
test("movable text preview shares export geometry and avoids character-count shrink for complex text",()=>{const v={text:"العربية 🏀",x:500,y:400,color:"white",size:32,rotation:45};assert.deepEqual(hoopCamTextFrame(v),{x:180,y:472,width:360,height:80,fontSize:32,rotation:45});assert.equal(hoopCamTextFrame({...v,text:"a".repeat(24)}).fontSize,332/24);const layer=readFileSync(new URL("../components/HoopCamPreviewLayers.tsx",import.meta.url),"utf8");assert.ok(layer.includes("adjustsFontSizeToFit")&&layer.includes("frame.rotation"));});
