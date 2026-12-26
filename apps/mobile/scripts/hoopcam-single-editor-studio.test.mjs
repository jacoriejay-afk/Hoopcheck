import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("camera and gallery clips hand off to the one full editor, not a limited editor",()=>{
 const screen=read("components/PrivateVideoCapture.tsx");
 assert.match(screen,/retainVideo\(temporary\.uri\)/);
 assert.match(screen,/return retainVideo\(capture\.video\.uri\)/);
 assert.match(screen,/draft\.current=video\.uri;captureEpoch\.current\.invalidate\(\);setUri\(video\.uri\)/);
 assert.match(screen,/if\(uri\)\{[\s\S]*<HoopCamVideoPreview[\s\S]*<HoopCamEditorToolRail[\s\S]*<HoopCamDrawingEditor[\s\S]*<HoopCamTextEditor[\s\S]*<HoopCamSpotlightEditor/);
 assert.match(screen,/if\(photo&&purpose==="highlight"\)[^\n]*<HoopCamPhotoStudio/);
 assert.match(read("components/MediaPostComposer.tsx"),/<HoopCamPhotoCanvas/);
 assert.doesNotMatch(screen,/Continue to normal editor|Save preview|Preview saved for this session|lighting are enabled in this editor build/i);
});

test("a Reel posts only from its explicitly restored current draft, and the editor holds all remote routes",()=>{
 const screen=read("components/PrivateVideoCapture.tsx");
 assert.match(screen,/await restorePrivateHoopCamDraft\(owner,valid,selectedDraftId\)[\s\S]*if\(!valid\(\)\|\|draft\.current\)[\s\S]*setRestoredReelDraft\(reelDraft&&resumeSavedDraft&&selectedDraftId/);
 assert.match(screen,/!branded&&loaded&&reelDraft&&restoredReelDraft\?\.uri===uri\?<ReelDraftPublishGate draftId=\{restoredReelDraft\.id\}/);
 assert.match(screen,/canCreateReel\}/);
 assert.match(screen,/canUseFeedDestination/);
 assert.match(screen,/hoopCamStoriesAvailable/);
 assert.match(screen,/await savePrivateHoopCamDraft\(owner,local,edit,valid/);
 assert.match(screen,/if\(valid\(\)\)\{if\(reelDraft&&!resumeSavedDraft\)leaveCapture\(\)/);
});

test("root never mounts the dock on the canonical HoopCam route, including the editing handoff",()=>{
 const layout=read("app/_layout.tsx");
 assert.match(layout,/import \{ mainDockRoutes \} from "\.\.\/src\/native\/mainDock"/);
 assert.match(layout,/pathname\.replace\(\/\\\/\+\$\/, ""\) !== mainDockRoutes\.camera \? <TabBar \/>/);
});

test("video share caption is persisted/restored separately and Studio restores it without opening publishing",()=>{
 const screen=read("components/PrivateVideoCapture.tsx"),gate=read("components/ReelDraftPublishGate.tsx"),publisher=read("components/HoopCamFeedPublisher.tsx");
 assert.match(screen,/await savePrivateHoopCamDraft\(owner,local,edit,valid,Math.round\(playhead.durationSeconds\*1000\),publishCaption\)/);
 assert.match(screen,/if\(!valid\(\)\|\|draft.current\)[\s\S]*setPublishCaption\(restored.publishCaption\);draft.current=restored.uri/);
 assert.match(screen,/restoredReelDraft\?\.uri===uri\?<ReelDraftPublishGate draftId=\{restoredReelDraft.id\} draftCaption=\{\{value:publishCaption,onChange:setPublishCaption,/);
 assert.match(screen,/caption=\{publishCaption\} setCaption=\{setPublishCaption\}/);
 assert.match(publisher,/value=\{caption\} onChangeText=\{setCaption\}/);
 assert.match(gate,/draftCaption\?<TextInput[\s\S]*value=\{draftCaption.value\} onChangeText=\{draftCaption.onChange\} editable=\{!draftCaption.disabled\} maxLength=\{2000\}/);
 assert.match(gate,/<Button disabled>Post<\/Button>/);
 assert.doesNotMatch(gate,/fetch|upload|onPress=.*Post/);
});
