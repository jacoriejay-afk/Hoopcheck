import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("paused playback still opens the permission-checked Studio workspace",()=>{
 const route=read("app/reels.tsx").split("function ReelsUnavailable()")[1];
 assert.ok(route.includes('router.push("/account/creator-studio")'));
 assert.doesNotMatch(route,/FeedScreen|readNativeReelCatalog|my_reel_pilot_enabled/);
 const studio=read("app/account/creator-studio.tsx");
 assert.ok(studio.includes('(selection||earlier)&&canManageReels?<Modal'));
});
test("required caption is editable beside the source action and consent remains required",()=>{
 const panel=read("app/account/reel-submissions.tsx"),composer=read("components/MediaPostComposer.tsx");
 assert.match(panel,/reelCaptionControl=\{<>[\s\S]*Video caption \(required\)[\s\S]*value=\{caption\} onChangeText=\{setCaption\}/);
 const field=composer.indexOf("reelSourceOnly?reelCaptionControl:null");
 assert.ok(field>composer.lastIndexOf("<ReelCoverPicker")&&field<composer.lastIndexOf("{primaryAction}"));
 assert.ok(composer.includes("reelSourceOnly&&!localReelDraftOnly&&video&&!caption.trim()"));
 assert.ok(composer.includes("Boolean(video) && !caption.trim()"));
 assert.match(panel,/op.action==="submit"&&!canSubmitReelSource\(\{legacyDraftOnly,managementOnly,consent,canCreate,postId:op.postId,selected,target\}\)/);
});
