import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {socialAccessCopy,socialAccessText} from "../../../lib/mobile-copy/social-access-copy.ts";
import {formatNativeRelativeTime} from "../src/native/languageFormat.ts";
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
 assert.match(feed,/formatNativeRelativeTime\(language,post\.created_at,now\)/);
 assert.match(feed,/direction:nativeDirection\(language\)/);
 assert.match(feed,/paddingStart: comment\.parent_id/);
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
