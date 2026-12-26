import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=name=>readFileSync(new URL("../components/"+name,import.meta.url),"utf8");

test("compact editing chrome preserves named accessible actions, large type and undo",()=>{
 const rail=read("HoopCamEditorToolRail.tsx");
 assert.match(rail,/compact=fontScale<=1.25/);
 assert.match(rail,/!compact\?<Text/);
 assert.match(rail,/accessibilityRole="button" accessibilityLabel=\{item.label\}/);
 assert.match(rail,/minWidth:compact\?48:76[\s\S]*minHeight:44/);
 assert.match(rail,/hasHistory=undo.enabled\|\|redo.enabled/);
 assert.match(rail,/hasHistory\?<\>/);
});

test("Video Next opens a review not an export; only explicit consent for the same original starts rendering",()=>{
 const video=read("PrivateVideoCapture.tsx");
 assert.match(video,/disabled=\{busy\|\|!loaded\|\|previewFailed\} onPress=\{confirmRender\}/);
 const review=video.slice(video.indexOf(" const confirmRender="),video.indexOf(" const confirmDiscardRecording="));
 assert.match(review,/Alert.alert\(hoopCamStudioText\(language,"next"\),ct\("exportAsk"\)/);
 assert.match(review,/text:ft\("Cancel"\),style:"cancel"/);
 assert.match(review,/text:ct\("createHighlight"\),onPress:\(\)=>\{\s*if\(draft.current!==original\|\|!current\(epoch\)\|\|lock.current\)return;/);
 assert.match(review,/setConsent\(true\);setTool\(null\);void highlightAction\("render",true\)/);
 assert.equal([...video.matchAll(/highlightAction\("render"/g)].length,1);
 assert.match(video,/!\(action==="render"\?approvedRender:consent\)/);
 assert.match(video,/consent:action==="render"\?approvedRender:consent/);
 assert.match(video,/fitVideo\?"Fill screen":"Fit entire video"/);
 assert.match(video,/previewFailed=failedPreview===previewKey/);
 assert.match(video,/onFailure=\{\(\)=>setFailedPreview\(previewKey\)\}/);
 assert.match(video,/previewFailed\?<Pressable[^\n]+accessibilityLabel=\{ft\("Retry video"\)\}[^\n]+setPreviewVersion/);
 assert.match(video,/draftAction\("save"\)/);
});
test("Photo Next remains in the editor; the draft action lives in the review",()=>{
 const photo=read("HoopCamPhotoCanvas.native.tsx");
 assert.match(photo,/StyleSheet.absoluteFill/);
 assert.doesNotMatch(photo,/exportEdit\("draft"\)/);
 assert.match(photo,/flexGrow:1,flexBasis:96[\s\S]*onPress=\{\(\)=>void exportEdit\("next"\)\}/);
 assert.match(photo,/fit\?"Fill screen":"Fit entire photo"/);
});
