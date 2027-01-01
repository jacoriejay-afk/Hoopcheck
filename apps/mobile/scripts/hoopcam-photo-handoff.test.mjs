import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const read=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");

test("HoopCam captures local photos without a verification evidence mode",()=>{
  const screen=read("components/PrivateVideoCapture.tsx");
  assert.match(screen,/<HoopCheckCamera key=\{open\}/);
  assert.doesNotMatch(screen,/verificationVideoSubmission|uploadToSignedUrl/);
  assert.match(screen,/capture.kind==="photo"[\s\S]{0,180}captureEpoch.current.matches\(epoch\)/);
  assert.match(screen,/if\(purpose!=="highlight"\|\|!isCameraCacheFile\(value.uri\)\|\|value.type!=="image\/jpeg"/);
  assert.match(screen,/canPublish=\{canWriteFeed&&publicationReceiptsEnabled\}/);
  assert.match(screen,/await waitForPhotoForeground[\s\S]{0,160}await readCurrentOwnerToken\(\)/);
});

test("HoopCam photos need explicit review and never use the raw-video export path",()=>{
  const studio=read("components/HoopCamPhotoStudio.tsx");
  const composer=read("components/MediaPostComposer.tsx");
  assert.match(studio,/libraryOnly cameraPhoto=\{photo\} cameraPhotoSuspended=\{suspended\} cameraPhotoPreferStory=\{preferStory\} caption=\{caption\}/);
  assert.match(studio,/await token\(\);[\s\S]*Sharing.shareAsync\(current.uri/);
  assert.match(studio,/cameraPhotoCanPublish=\{canPublish\} cameraPhotoShare=\{share\}/);
  assert.match(composer,/const activePhoto=photos\[0\]/);
  assert.match(composer,/await cameraPhotoShare\(activePhoto\)/);
  assert.match(composer,/if \(!canPublish \|\| working.current/);
  assert.match(composer,/canPublish&&publicationReceiptsEnabled/);
  assert.doesNotMatch(studio,/publishMediaPost\(|sendWithPublicationReceipt\(/);
  assert.match(composer,/useState<Photo\[\]>\(\(\)=>cameraPhoto&&!reelSourceOnly\?\[cameraPhoto\]:\[\]\)/);
  assert.match(composer,/sendWithPublicationReceipt\(userId/);
  assert.match(composer,/temporary\)discardCameraFile\(uri\)/);
});

test("Chat camera output stays as the active caller's JPEG draft pending an explicit send",()=>{
  const chat=read("app/messages.tsx");
  const camera=read("components/chat/ChatCameraPhoto.tsx");
  assert.match(camera,/Platform.OS==="web"\)return null/);
  assert.match(camera,/<HoopCheckCamera photoOnly/);
  const body=chat.slice(chat.indexOf("function acceptCameraPhoto"),chat.indexOf("async function sendVoice"));
  assert.match(body,/selected.status!=="accepted"/);
  assert.match(body,/await verifyChatPeer\(userId,peer,signal\)/);
  assert.match(body,/authIdentity.current===userId/);
  assert.match(body,/preview:photo.uri,attempted:false/);
  assert.match(body,/!retained\)discardCameraFile\(photo.uri\)/);
  assert.doesNotMatch(body,/sendAttachmentMessage\(|\.upload\(|\.insert\(/);
});

test("cancelling a photo retake keeps the existing reviewed photo, caption, and edits mounted",()=>{
  const screen=read("components/PrivateVideoCapture.tsx");
  const studio=read("components/HoopCamPhotoStudio.tsx");
  assert.match(screen,/if\(photo&&purpose==="highlight"\)return <View style=\{\{flex:1,backgroundColor:t.background\}\}>\{!accessVerified\?accessPending:null\}<HoopCamPhotoStudio key=\{photo.uri\}/);
  assert.match(screen,/openingCamera=\{busy\|\|open!==null\} preferStory=\{storyEntry\} cameraError=\{message\}/);
  assert.match(screen,/onExit=\{returnToCapture\}[\s\S]*?\/>\{cameraModal\}<\/View>/);
  assert.match(screen,/navigation.setOptions\(\{headerShown:!immersiveEditor\}\)/);
  assert.match(screen,/purpose==="highlight"&&!invalid&&\(direct\|\|Boolean\(photo\|\|uri\)\)/);
  assert.doesNotMatch(screen,/if\(photo&&open===null/);
  assert.match(studio,/cameraError\?<Text accessibilityRole="alert"/);
  assert.match(studio,/disabled=\{busy\|\|openingCamera\} onPress=\{onRetake\}/);
  assert.match(studio,/pointerEvents=\{openingCamera\?"none":"auto"\}><|pointerEvents=\{openingCamera\?"none":"auto"\} /);
});


test("HoopCam supports gallery replacement without discarding the prior media on cancel or admitting library evidence",()=>{
 const screen=read("components/PrivateVideoCapture.tsx"),studio=read("components/HoopCamPhotoStudio.tsx");
 const gallery=screen.slice(screen.indexOf("async function anyFromGallery"),screen.indexOf("function accept(epoch"));
 assert.match(gallery,/purpose!=="highlight"/);
 assert.match(gallery,/await chooseHoopCamAsset\(\)/);
 assert.match(gallery,/if\(!selected\|\|!active\(\)\)return/);
 assert.match(gallery,/await copyGalleryVideoForReview\(source,temporary,video\.size,copyAsync,copyActive,readCurrentOwnerToken\)/);
 assert.match(gallery,/video\.durationMs!>60000/);
 assert.match(gallery,/const copyActive=\(\)=>active\(\)&&current\(copyEpoch\);[\s\S]*?readCurrentOwnerToken\)\|\|!copyActive\(\)\)return;[\s\S]*?retainVideo\(temporary\.uri\)/);
 assert.match(gallery,/if\(temporary&&!retained\)discardCameraFile\(temporary\.uri\)/);
 assert.doesNotMatch(gallery,/discardCameraFile\(selected\.uri\)|submit\(|\.upload\(/);
 assert.match(studio,/disabled=\{busy\|\|openingCamera\} onPress=\{onChoosePhoto\}/);
});


test("local photo review keeps the same editor mounted and checks access before saving or publishing",()=>{
  const composer=read("components/MediaPostComposer.tsx");
  assert.match(composer,/const showCameraEditor=!cameraPhotoReview&&!cameraPhotoSuspended/);
  assert.match(composer,/<HoopCamPhotoCanvas key=\{editPhoto.uri\}/);
  assert.match(composer,/void token\(\)\.then\(\(\)=>\{if\(current!==generation.current\|\|captureScope.current.revision!==scope\|\|!captureScope.current.enabled\)throw Error\("Account changed."\);return cameraPhotoSaveDraft\(photos\[0\]\)/);
  assert.match(composer,/setEditorSource\(editPhoto\);\s*setPhotos\(\[edited\]\);\s*setCameraPhotoReview\(true\)/);
  assert.match(composer,/return <>\{nativeCameraEditor\}/);
  assert.match(composer,/if\(editorSource\)setPhotos\(\[editorSource\]\);setCameraPhotoReview\(false\)/);
});

test("a confirmed HoopCam Story renders an owner-scoped receipt after clearing the draft",()=>{
  const composer=read("components/MediaPostComposer.tsx");
  const upload=composer.slice(composer.indexOf("async function publishCameraStory"),composer.indexOf("async function publish()"));
  assert.match(upload,/await publishPhotoStory\([\s\S]*?if\(sameOwner\(\)\)\{setPhotos\(\[\]\);setPreviousCameraPhoto\(null\);setStoryPublished\(\{owner:userId,audience\}\);\}/);
  assert.match(upload,/working\.current\|\|unconfirmed\|\|storyUnconfirmed\|\|storyPublished/);
  const receiptAt=composer.indexOf("if(cameraPhoto&&(storyPublished?.owner===userId||cameraFeedPublished?.owner===userId))");
  const reviewAt=composer.indexOf("if(cameraPhoto&&photos[0])");
  assert.ok(receiptAt>=0&&receiptAt<reviewAt,"confirmed receipt must render before any photo-dependent branch");
  const receipt=composer.slice(receiptAt,composer.indexOf("const editPhoto",receiptAt));
  assert.doesNotMatch(receipt,/photos\[|photo\.uri|publishCameraStory\(/);
  assert.match(receipt,/cameraPhotoSuspended\|\|!enabled\?null/);
  assert.match(receipt,/onPress=\{finishStory\}/);
  assert.match(composer,/const active=\(\)=>captureScope\.current\.enabled&&captureScope\.current\.userId===userId&&captureScope\.current\.revision===scope&&AppState\.currentState==="active"/);
  assert.match(composer,/const result=cameraFeedPublished\?\.owner===userId\?onPublished\(cameraFeedPublished\.postId\):onPublished\(\);[\s\S]*?if\(accepted===false\)retry\(\)/);
  assert.match(composer,/captureScope\.current\.userId===userId&&cameraPhoto\)\{[\s\S]*?pendingMedia\.current=null;setPhotos\(\[\]\);[\s\S]*?setCameraFeedPublished\(\{owner:userId,postId\}\)/);
  assert.match(composer,/storyPublished \|\| cameraFeedPublished \|\| segmentsOpen/);
  assert.match(composer,/useEffect\(\(\)=>\{finishStory\(\);\},\[finishStory\]\)/);
  assert.match(receipt,/Continue to HoopFeed/);
});

test("confirmed native Story removal continues or closes rather than incorrectly requesting retry",()=>{
 const stories=read("components/PhotoStories.tsx");
 const remove=stories.slice(stories.indexOf("async function remove(post:Story)"),stories.indexOf("const visible=rows.filter"));
 assert.match(remove,/await deleteOwnedFeedPost\(supabase,uid,post.id\);/);
 assert.match(remove,/if\(initialEntry.current===post.id\)initialEntry.current=undefined/);
 assert.match(remove,/storyVisible\(row,removedAt\)&&!verifiedBlocks.current.includes\(row.author_id\)/);
 assert.match(remove,/if\(nextStory&&nextStory.id!==post.id\)\{setSelected\(nextStory.id\);setNow\(removedAt\);setMessage\(""\);\}\s*else close\(\)/);
 assert.match(remove,/catch\{if\(alive.current\)setMessage\("Removal could not be confirmed/);
});

test("confirmed rendered video cannot post again while navigation waits for foreground access",()=>{
 const pub=read("components/HoopCamFeedPublisher.tsx"),capture=read("components/PrivateVideoCapture.tsx");
 assert.match(pub,/confirmedRef.current=true;[\s\S]*?remember\(null\);setConfirmedPost/);
 assert.match(pub,/working.current\|\|confirmedRef.current\|\|uncertain/);
 assert.match(pub,/if\(onPublished\(confirmedPost.id,confirmedPost.tagAfter\)===false\)returnStarted.current=false/);
 assert.match(pub,/if\(confirmedPost\)return <View testID="hoopcam-video-published"/);
 assert.match(capture,/if\(!id\|\|!current\(generation.current\)\)return false;if\(selected==="feed"\)return completeFeed/);
});
