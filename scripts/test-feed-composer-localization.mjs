import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import {feedComposerCopy,composerText} from "../lib/mobile-copy/feed-composer-copy.ts";
import {feedReportCopy} from "../lib/mobile-copy/feed-report-copy.ts";
import {FEED_DISCLOSURES,readFeedDisclosure,setFeedDisclosure} from "../lib/hoopfeed/content-origin.ts";
test("composer controls cover all locales; source disclosures retain canonical tags",()=>{
 assert.deepEqual(Object.keys(feedComposerCopy).sort(),Object.keys(feedReportCopy).sort());
 for(const [lang,row] of Object.entries(feedComposerCopy)){
  assert.deepEqual(Object.keys(row),Object.keys(feedComposerCopy.en));
  for(const value of Object.values(row))assert.ok(value.trim());
  for(const item of FEED_DISCLOSURES){assert.ok(composerText(lang,item.id));assert.equal(readFeedDisclosure(setFeedDisclosure("Game footage",item.id)),item.id);}
 }
 assert.equal(composerText("constructor","send"),"Send");
});
test("localization leaves composer permissions, evidence and sharing actions unchanged",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 for(const p of ["components/WebFeedComposerTools.tsx","apps/mobile/components/FeedComposerTools.tsx"]){const s=read(p);assert.ok(s.includes('ct(item.id)'));assert.ok(s.includes("setFeedDisclosure(draft,signals.disclosure===item.id?null:item.id)"));assert.ok(s.includes("canMention")&&s.includes("canTag")&&s.includes("screenFeedTrust(draft)"));}
 const s=read("apps/mobile/components/FeedSharePanel.tsx");assert.ok(s.includes("sendFeedShare(origin,bearer,postId,recipient,controller.signal,firstPartyJsonFetch)"));assert.ok(s.includes("repostFeedPost(origin, bearer, postId, quote, firstPartyTextFormFetch)"));
});

test("Reel audio labels retain export and volume callbacks",()=>{
 for(const lang of Object.keys(feedComposerCopy))for(const key of ["audio","mute","silent","restore"])assert.ok(composerText(lang,key).trim());
 const s=readFileSync(new URL("../apps/mobile/components/ReelAudioControls.tsx",import.meta.url),"utf8");
 assert.ok(s.includes('ct("silent")')&&s.includes('ct("restore")')&&s.includes("onPress={onMute}")&&s.includes("onPress={onRestore}")&&s.includes("onPress={()=>onVolume(v)}"));
});

 test("group entry and audio safety copy cover all locales",()=>{
  for(const lang of Object.keys(feedComposerCopy))for(const key of ["groupTagline","groupFind","groupInvalid","audioPreview","audioRights"])assert.ok(composerText(lang,key).trim());
  const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
  for(const key of ["audioPreview","audioRights"])assert.ok(read("apps/mobile/components/ReelAudioControls.tsx").includes('ct("'+key+'")'));
  for(const key of ["groupTagline","groupFind","groupInvalid"])assert.ok(read("apps/mobile/app/hoopgroups.tsx").includes('ct("'+key+'")'));
  assert.ok(read("app/hoopgroups/page.tsx").includes('composerText(language,"groupTagline")'));
 });
