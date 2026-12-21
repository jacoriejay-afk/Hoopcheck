import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {canSubmitReelSource,hoopCamReelSourceEligible} from "../src/native/reelSubmissionReceipts.ts";
const valid={durationSeconds:60,sizeBytes:1024,contentType:"video/mp4",watermarkApplied:true,endCardApplied:true};
test("HoopCam Reel preflight counts the final branded video duration",()=>{
 assert.equal(hoopCamReelSourceEligible(valid),true);
 for(const change of [{durationSeconds:60.01},{durationSeconds:NaN},{durationSeconds:0},{sizeBytes:50*1024*1024+1},{contentType:"video/quicktime"},{watermarkApplied:false},{endCardApplied:false}])assert.equal(hoopCamReelSourceEligible({...valid,...change}),false);
});
test("Reel handoff keeps community consent separate from submission consent",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const studio=read("../components/PrivateVideoCapture.tsx"),publisher=read("../components/HoopCamFeedPublisher.tsx"),panel=read("../app/account/reel-submissions.tsx");
 assert.match(studio,/pathname:"\/account\/creator-studio"/);
 assert.match(publisher,/reel&&!sourceConsent/);
 assert.match(publisher,/sendWithPublicationReceipt/);
 assert.doesNotMatch(publisher,/requestReelSubmissions\(/);
 assert.match(panel,/op.action==="submit"&&!canSubmitReelSource/);
 const postId="0f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
 const exact={legacyDraftOnly:false,managementOnly:true,consent:true,canCreate:true,postId,selected:postId,target:postId};
 assert.equal(canSubmitReelSource(exact),true);
 for(const change of [{legacyDraftOnly:true},{consent:false},{canCreate:false},{selected:null},{target:null},{postId:"local-draft"},{postId:"aa7beccd-4498-4ab8-830a-37ad1e4a2ad5"}]){
  assert.equal(canSubmitReelSource({...exact,...change}),false);
 }
 assert.equal(canSubmitReelSource({...exact,managementOnly:false,target:null,selected:null}),true);
 assert.equal(canSubmitReelSource({...exact,managementOnly:false,legacyDraftOnly:true}),false);
});

test("HoopCam recovery revalidates the current account without requiring the render token or local file",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const studio=read("../components/PrivateVideoCapture.tsx"),publisher=read("../components/HoopCamFeedPublisher.tsx");
 const recover=publisher.slice(publisher.indexOf(" async function recover("),publisher.indexOf(" return <ScrollView"));
 assert.match(studio,/authorize=\{\(\)=>authorizeFeed\(branded\)\} authorizeRecovery=\{readCurrentOwnerToken\}/);
 const current=studio.slice(studio.indexOf("async function readCurrentOwnerToken"),studio.indexOf(" function retainPhoto"));
 assert.match(current,/readStableMfaSession\(supabase,owner\)/);
 assert.match(current,/proof.assurance.required\|\|!current\(epoch\)/);
 assert.match(recover,/awaitAbortable\(authorizeRecovery,abort.signal/);
 assert.doesNotMatch(recover,/awaitAbortable\(authorize,|\.video|receipt\.uri/);
 assert.match(recover,/\(cancelMissing&&!expected\)/);
 assert.match(recover,/cancelMissing&&Boolean\(expected\),expected\?\?undefined/);
 assert.match(publisher,/pendingId\?<Button secondary disabled=\{busy\} onPress=\{\(\)=>void recover\(true\)\}/);
});

test("HoopCam video and photo caption controls stay reachable with the keyboard open",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 assert.match(read("../components/HoopCamFeedPublisher.tsx"),/automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode=/);
 assert.match(read("../components/HoopCamPhotoStudio.tsx"),/<KeyboardAvoidingView/);
 const reviewer=read("../components/MediaPostComposer.tsx").split('testID="hoopcam-photo-review"')[1].split('</KeyboardAvoidingView>')[0];
 assert.match(reviewer,/behavior=\{Platform.OS==="ios"\?"padding":undefined\}/);
 assert.match(reviewer,/<ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"[^>]*>[\s\S]*\{cameraPhotoCaptionControl\}[\s\S]*?<\/ScrollView>/);
 const destinationAt=reviewer.indexOf("<Sheet open=");
 assert.ok(destinationAt>reviewer.indexOf("</ScrollView>"),"photo caption scrolling stays separate from destination controls");
 const entry=reviewer.slice(0,destinationAt),destinations=reviewer.slice(destinationAt);
 assert.match(entry,/\{!cameraDestinationSheet\?publishFeedback:null\}/);
 assert.match(entry,/onPress=\{\(\)=>setCameraDestinationSheet\("all"\)\}/);
 assert.match(destinations,/\{cameraDestinationSheet==="all"&&!cameraPhotoPreferStory\?primaryAction:null\}[\s\S]*\{publishFeedback\}/);
 assert.match(reviewer,/resizeMode="contain"[\s\S]*width:"100%",height:"100%"/);
});

test("acknowledged HoopCam publication opens the exact Feed post with or without tag-after",()=>{
 const studio=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
 assert.match(studio,/id=reelSourceHint\(postId\)/);
 assert.match(studio,/if\(id&&tagAfter\)router.navigate\(\{pathname:"\/feed",params:\{post:id,tagPost:"1"\}\}\)/);
 assert.match(studio,/else if\(fromFeed&&router.canGoBack\(\)\)router.back\(\);/);
});


test("media composer reconciles only the exact reserved draft and cannot replay a completed receipt",()=>{
 const composer=readFileSync(new URL("../components/MediaPostComposer.tsx",import.meta.url),"utf8");
 assert.match(composer,/pendingMedia.current=\{owner:userId,id,coverMs,backedUp\}/);
 assert.match(composer,/recoverNativePublicationDetails\([^\n]*reserved\?\.id\)/);
 assert.match(composer,/if\(reserved&&\(state==="published"\|\|state==="removed"\)\)\{[\s\S]*?setPhotos\(\[\]\);setVideo\(null\)/);
});

test("HoopCam highlight publication stays player-only; Studio also accepts the verified eligible creator",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const studio=read("../components/PrivateVideoCapture.tsx"),panel=read("../app/account/reel-submissions.tsx");
 assert.match(studio,/canUseReelDestination=purpose==="highlight"&&role==="player"&&canWriteFeed&&publicationReceiptsEnabled&&nativeReelSubmissionsEnabled/);
 assert.match(studio,/canCreateReel=canUseReelDestination&&!!branded&&hoopCamReelSourceEligible\(branded\)/);
 assert.match(studio,/\{!reelDraft&&canUseReelDestination\?<Button disabled=\{busy\|\|!consent\|\|!canCreateReel\}/);
 assert.match(panel,/account&&active&&!offline&&\(pilot\|\|\(nativeReelSubmissionsEnabled&&\(account\.user\.accountType==="player"\|\|account\.user\.id===creatorOwner\)\)\)/);
 assert.match(panel,/account\.user\.id===pilotOwner/);
 assert.match(panel,/requestReelSubmissions\(supabase,owner,op,c\.signal,nativeReelSubmissionsEnabled\|\|pilot,pilot\)/);
 assert.match(panel,/canCreate=\{Boolean\(account\.features\.canWriteHoopFeed&&!offline&&publicationReceiptsEnabled\)\}/);
 const creator=read("../app/account/creator-studio.tsx");
 assert.match(creator,/rpc\("my_creator_reel_workspace_enabled"\).*setHeader\("Authorization","Bearer "\+session\.access_token\)/);
 assert.match(creator,/result\.data===true[^;]*latest\.data\.session\.access_token===session\.access_token[^;]*setPilotReelOwner\(owner\);else setCreatorReelOwner\(owner\)/);
});
