import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {socialAccessCopy,socialAccessText} from "../../../lib/mobile-copy/social-access-copy.ts";
import {followingTabLabel,formatNativeRelativeTime,formatNativeFeedPostAge} from "../src/native/languageFormat.ts";
import {nativeDirection} from "../src/native/languageCopy.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("all 19 locales supply their own social access, playback and camera strings",()=>{
 const keys=["feedChecking","feedReconnect","feedUnverified","feedDisabled","feedMembership","feedError","olderError","reelTagline","linkCopied","linkCopyError","verificationCamera","verification","videoPlayer"];
 assert.deepEqual(Object.keys(socialAccessCopy),["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"]);
 for(const lang of Object.keys(socialAccessCopy))for(const key of keys){
  assert.ok(socialAccessText(lang,key).trim().length>2,lang+" "+key);
  if(lang!=="en")assert.notEqual(socialAccessText(lang,key),socialAccessText("en",key),lang+" "+key);
 }
 assert.equal(socialAccessText("toString","feedChecking"),socialAccessText("en","feedChecking"));
});
test("real Feed and Reel playback use localized presentation without rewriting posts or captions",()=>{
 const feed=read("../app/feed.tsx"),web=read("../../../app/reels/ReelsViewer.tsx");
 assert.match(feed,/social\("feedChecking"\)/);
 assert.match(feed,/formatNativeFeedPostAge\(language,post\.created_at,now\)/);
 assert.match(feed,/direction:nativeDirection\(language\)/);
 assert.match(feed,/paddingStart: comment\.depth \? 8 : 0/);
 assert.match(feed,/socialText\(comment\.body\)/);
 assert.match(web,/socialAccessText\(language,"reelTagline"\)/);
 assert.match(web,/post\.caption\.slice\(0, 2000\)/);
 const now=Date.parse("2026-12-14T12:00:00Z"),past=now-120000;
 for(const lang of ["es","ar","he","ja"])assert.notEqual(formatNativeRelativeTime(lang,past,now),formatNativeRelativeTime("en",past,now));
 for(const lang of ["ar","he"])assert.equal(nativeDirection(lang),"rtl");
 assert.equal(nativeDirection("es"),"ltr");
});

import {feedRecoveryCopy,feedRecoveryStatus,feedRecoveryText} from "../../../lib/mobile-copy/feed-recovery-copy.ts";
test("publication recovery keeps its original state machine and supplies all seven labels per language",()=>{
 assert.deepEqual(Object.keys(feedRecoveryCopy),Object.keys(socialAccessCopy));
 for(const lang of Object.keys(feedRecoveryCopy))for(const key of ["published","removed","cancelled","missing","none","verify","cancel"]){
  assert.ok(feedRecoveryText(lang,key).trim().length>2);
  if(lang!=="en")assert.notEqual(feedRecoveryText(lang,key),feedRecoveryText("en",key));
 }
 assert.equal(feedRecoveryStatus("he",null),feedRecoveryText("he","none"));
 assert.match(read("../app/feed.tsx"),/feedRecoveryStatus\(language,state\)/);
});

import {feedInteractionCopy,feedInteractionText} from "../../../lib/mobile-copy/feed-interaction-copy.ts";
test("native feed composer labels and placeholders exist in all 19 locales",()=>{
 assert.deepEqual(Object.keys(feedInteractionCopy),Object.keys(socialAccessCopy));
 for(const lang of Object.keys(feedInteractionCopy)){
  assert.equal(feedInteractionCopy[lang].length,20);
  for(const phrase of feedInteractionCopy[lang])assert.ok(phrase.trim().length>1);
  for(const key of ["answer","removeAnswer"])assert.equal(feedInteractionText(lang,key).split("{n}").length,2);
 }
 const feed=read("../app/feed.tsx");
 for(const original of ["value={draft}","value={location}","value={option}","value={commentDraft}","socialText(comment.body)"])assert.ok(feed.includes(original),original);
 assert.match(feed,/location\|\|feedCopy\("location"\)/);
 assert.match(feed,/pollOrdinal\("removeAnswer",index\)/);
});

import {socialFeedbackCopy,socialFeedbackText} from "../../../lib/mobile-copy/social-feedback-copy.ts";
test("secondary social feedback is complete across the supported locales without exposing share or private upload internals",()=>{
 assert.deepEqual(Object.keys(socialFeedbackCopy),Object.keys(socialAccessCopy));
 for(const language of Object.keys(socialFeedbackCopy)){
  assert.equal(socialFeedbackCopy[language].length,10);
  for(const value of socialFeedbackCopy[language])assert.ok(value.trim().length>3);
  assert.notEqual(socialFeedbackText(language,"uploadUnconfirmed"),socialFeedbackText(language,"uploadPrivate"));
 }
 const feed=read("../app/feed.tsx"),share=read("../components/FeedSharePanel.tsx"),camera=read("../components/PrivateVideoCapture.tsx");
 assert.match(feed,/<DestructiveActionSheet open=\{[^}]*deleteIntent\.scope===scope&&focused&&canRead\}/);
 assert.match(feed,/title=\{deleteIntent\?\.commentId\?[^}]*:feedback\("deleteTitle"\)\}/);
 assert.match(feed,/body=\{deleteIntent\?\.commentId\?[^}]*:feedback\("deleteBody"\)\}/);
 assert.match(feed,/onConfirm=\{\(\)=>void commitDeletion\(\)\}/);
 assert.match(feed,/await deleteOwnedFeedPost\(supabase,uid,postId\)/);
 assert.doesNotMatch(share,/setError\([^;\n]*\.message/);
 assert.match(share,/preview\|\|"HoopFeed post"/);
 assert.match(share,/visibleConnections\(result\.data,role\)/);
 assert.doesNotMatch(camera,/uploadToSignedUrl|verificationVideoSubmission/);
 assert.doesNotMatch(camera,/editor build|normal editor|Save preview|Preview saved for this session/);
 assert.match(camera,/Couldn’t open HoopCam/);
});

import {feedAccessibilityCopy,feedAccessibilityText} from "../../../lib/mobile-copy/feed-accessibility-copy.ts";
test("screen reader and search labels cover all locales, preserve English names and don't change search permissions",()=>{
 const feed=read("../app/feed.tsx");
 assert.deepEqual(Object.keys(feedAccessibilityCopy),Object.keys(socialAccessCopy));
 const labels={createPost:"Create HoopFeed post",reportReel:"Report this Reel",blockAccount:"Block this HoopCheck account",deletePost:"Delete your HoopFeed post",search:"Search authorized HoopFeed posts or creators",writePost:"Write a HoopFeed post"};
 for(const [key,label] of Object.entries(labels)){
  assert.equal(feedAccessibilityText("en",key),label);
  assert.ok(feed.includes('feedLabel("'+key+'")'));
  for(const lang of Object.keys(feedAccessibilityCopy).filter(l=>l!=="en"))assert.notEqual(feedAccessibilityText(lang,key),label);
 }
 for(const lang of Object.keys(feedAccessibilityCopy)){
  assert.equal(feedAccessibilityCopy[lang].length,9);
  assert.ok(feedAccessibilityText(lang,"searchTopics").includes("#"));
 }
 assert.match(feed,/value=\{explore.search\}/);
 assert.match(feed,/applied:cleanExploreSearch\(current.search\)/);
});

test("live post labels show full elapsed time and translate the Following navigation label",()=>{
  const tick=Date.parse("2026-12-17T12:00:00Z");
  assert.equal(formatNativeRelativeTime("en","2026-12-17T09:00:00Z",tick),"3 hours ago");
  assert.equal(formatNativeRelativeTime("en","2026-12-17T09:00:00Z",tick+3600000),"4 hours ago");
  assert.equal(formatNativeFeedPostAge("en","2026-12-01T12:00:00Z",tick),"2 weeks ago");
  assert.equal(formatNativeFeedPostAge("en","2026-12-17T09:00:00Z",tick),"3 hours ago");
  assert.equal(followingTabLabel("en"),"Following");
  for(const language of ["es","ar","ja","az"]) assert.notEqual(followingTabLabel(language),"Following");
});
