import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=name=>readFileSync(new URL("../components/"+name,import.meta.url),"utf8");

test("HoopCam photo/video share one labeled rail while keeping original canvas and editor actions",()=>{
 const rail=read("HoopCamEditorToolRail.tsx"),photo=read("HoopCamPhotoCanvas.native.tsx"),video=read("PrivateVideoCapture.tsx");
 assert.match(rail,/hoopcam-editor-tool-rail[\s\S]*accessibilityLabel=\{item.label\}/);
 assert.match(rail,/minHeight:44/);
 assert.match(rail,/direction:rtl\?"rtl":"ltr"/);
 assert.match(rail,/<\/ScrollView>[\s\S]*hoopcam-history-undo[\s\S]*hoopcam-history-redo/);
 for (const source of [photo,video]) {
  assert.equal([...source.matchAll(/<HoopCamEditorToolRail /g)].length,1);
  assert.match(source,/rtl=\{nativeDirection\(language\)==="rtl"\}/);
  assert.match(source,/previous===id\?null:id|old===id\?null:id/);
 }
 assert.match(photo,/<Svg key=\{previewAttempt\}/);
 assert.doesNotMatch(photo,/exportEdit\("draft"\)/);assert.match(photo,/exportEdit\("next"\)/);
 assert.match(video,/studioToolsEnabled\?null:visibleTools\[0\]/);
 assert.match(video,/activeTool&&controls\?<ScrollView/);
 assert.match(video,/const previewKey=source\+":"\+previewVersion/);
 assert.match(video,/HoopCamVideoPreview key=\{previewKey\}/);
 assert.match(video,/disabled=\{busy\|\|!loaded\|\|previewFailed\} onPress=\{confirmRender\}/);
});
