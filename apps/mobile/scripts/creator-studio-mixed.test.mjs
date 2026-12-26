import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {creatorMixedKeys,creatorMixedRows,creatorMixedText,creatorGridWidth} from "../src/native/creatorMixedCopy.ts";
import {nativeLocales} from "../src/native/languageFormat.ts";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("all nineteen native locales have all mixed Studio labels, and the owner headline stays exact",()=>{
 assert.equal(Object.keys(nativeLocales).length,19);
 for(const language of Object.keys(nativeLocales)){
  assert.equal(creatorMixedRows[language].length,creatorMixedKeys.length,language);
  for(const key of creatorMixedKeys)assert.ok(creatorMixedText(language,key).trim(),language+":"+key);
 }
 assert.equal(creatorMixedText("en","mark"),"MAKE YOUR MARK.");
});
test("mixed Studio keeps identity above tabs and workbench, existing direct capture gate, and explicit existing editor",()=>{
 const studio=read("../app/account/creator-studio.tsx");
 const preview=read("../components/CreatorShowcasePreview.tsx");
 assert.ok(studio.indexOf("<CreatorShowcasePreview")<studio.indexOf('accessibilityRole="tablist"'));
 assert.ok(studio.indexOf('accessibilityRole="tablist"')<studio.indexOf('<CreatorReelDraftShelf'));
 assert.ok(studio.indexOf('<CreatorReelDraftShelf')<studio.indexOf('<CreatorPublishedReels'));
 assert.match(studio,/canCreate&&!offline&&localOwner===owner&&Boolean\(owner\)/);
 assert.match(studio,/const canManageReels=Boolean\(owner&&localOwner===owner&&active&&!offline/);
 assert.match(studio,/canRead=\{localOwner===owner&&account\?\.features\.canReadHoopFeed===true\}/);
 assert.match(studio,/params:\{capture:"1",reelDraft:"1",upload:"1"\}/);
 assert.match(studio,/params:\{capture:"1",reelDraft:"1"\}/);
 assert.match(preview,/router.push\("\/account\/creator-showcase"\)/);
 assert.doesNotMatch(preview,/saveCreatorStudio|fetch\(|supabase\.from\(|account\.user\.name|avatar_moderation_status/);
 assert.match(preview,/readCreatorStudio\(origin,token,owner,controller.signal,firstPartyJsonFetch\)/);
 assert.match(preview,/getUser\(token\)/);
 assert.match(preview,/sameAuthSessionToken\(token,after.data.session.access_token\)/);
 assert.match(preview,/preview\?\.scope===scope/);
 assert.match(preview,/!creator.isPublished\?"private":visible.state\?\.moderationStatus==="normal"\?"published":"held"/);
 assert.match(preview,/Array.from\(name\).slice\(0,2\)/);
});
test("draft tiles keep existing local metadata and false-empty gate; published grid uses Checks, not fabricated views",()=>{
 const drafts=read("../components/CreatorReelDraftShelf.tsx"),reels=read("../components/CreatorPublishedReels.tsx");
 assert.match(drafts,/draft.savedAtMs===null\?"":formatNativeRelativeTime/);
 assert.match(drafts,/disabled=\{!onNewDraft\|\|busy\}/);
 assert.match(drafts,/earlierStatus!=="ready"/);
 assert.match(reels,/trueEmpty=visible.length===0&&!offline&&\(allowed\|\|canManage\)&&settledScope===readScope&&!notice/);
 assert.match(reels,/expanded\?visible:visible.slice\(0,6\)/);
 assert.match(reels,/const expanded=Boolean\(owner&&expandedFor===owner\)/);
 assert.doesNotMatch(reels,/setExpanded\(false\)/);
 assert.match(reels,/row.checks===1\?"Check":"Checks"/);
 assert.doesNotMatch(reels,/views_count|view_count|[0-9] views/);
});

test("standard grid stays three columns, compact and large-text layouts remain legible",()=>{
 assert.equal(creatorGridWidth(390,1),"31%");
 assert.equal(creatorGridWidth(320,1),"48%");
 assert.equal(creatorGridWidth(430,1.8),"100%");
});
