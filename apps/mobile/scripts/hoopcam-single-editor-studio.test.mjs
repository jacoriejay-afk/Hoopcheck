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
 assert.match(screen,/!reelDraft&&canUseReelDestination\?<Button/);
 assert.match(screen,/!reelDraft&&canWriteFeed&&publicationReceiptsEnabled\?<Button/);
 assert.match(screen,/!reelDraft&&hoopCamStoriesAvailable/);
 assert.match(screen,/await savePrivateHoopCamDraft\(owner,local,edit,valid/);
 assert.match(screen,/if\(valid\(\)\)\{if\(reelDraft&&!resumeSavedDraft\)leaveCapture\(\)/);
});

test("root never mounts the dock on the canonical HoopCam route, including the editing handoff",()=>{
 const layout=read("app/_layout.tsx");
 assert.match(layout,/import \{ mainDockRoutes \} from "\.\.\/src\/native\/mainDock"/);
 assert.match(layout,/pathname\.replace\(\/\\\/\+\$\/, ""\) !== mainDockRoutes\.camera \? <TabBar \/>/);
});
