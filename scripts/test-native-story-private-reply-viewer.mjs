import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {stripTypeScriptTypes} from "node:module";
const from=path=>readFile(new URL(path,import.meta.url),"utf8");
const [stateSrc,composer,viewer,route]=await Promise.all([
 "../apps/mobile/src/native/storyReplyDraft.ts",
 "../apps/mobile/components/PrivateStoryReplyComposer.tsx",
 "../apps/mobile/components/HoopStoryViewer.tsx",
 "../apps/mobile/components/PhotoStories.tsx",
].map(from));
const {createStoryReplyDraftCache,EMPTY_STORY_REPLY_DRAFT,editStoryReply,startStoryReply,confirmStoryReply,sameReplyScope}=await import(
 "data:text/javascript;charset=utf-8,"+encodeURIComponent(stripTypeScriptTypes(stateSrc)));
const ids=Array.from({length:7},(_,n)=>"00000000-0000-4000-8000-"+String(n+1).padStart(12,"0"));
const [owner,author,story,attemptId,otherOwner,otherStory,otherReceipt]=ids;
let now=10000;
const cache=createStoryReplyDraftCache(()=>now);
const scope={owner,author,story,expiresAt:new Date(20000).toISOString()};
const edited=editStoryReply(EMPTY_STORY_REPLY_DRAFT,"  Good game  ");
assert.ok(cache.save(scope,edited));
assert.deepEqual(cache.read(scope),edited);
const pending=startStoryReply(cache.read(scope),()=>attemptId);
assert.deepEqual(pending.attempt,{id:attemptId,body:"Good game"});
assert.ok(cache.save(scope,pending));
assert.equal(startStoryReply(cache.read(scope),()=>{throw Error("no duplicate identity");}),pending,"viewer reopen preserves pending identity");
assert.equal(editStoryReply(pending,"Changed text"),pending,"uncertain accepted request cannot change body");
assert.equal(confirmStoryReply(pending,otherReceipt),pending,"foreign receipt can't clear draft");
assert.deepEqual(cache.read({...scope,owner:otherOwner}),EMPTY_STORY_REPLY_DRAFT);
assert.deepEqual(cache.read({...scope,story:otherStory}),EMPTY_STORY_REPLY_DRAFT);
assert.deepEqual(cache.read({...scope,author:otherOwner}),EMPTY_STORY_REPLY_DRAFT);
assert.equal(cache.save({...scope,author:otherOwner},edited),false);
assert.equal(sameReplyScope(scope,{...scope,expiresAt:new Date(18000).toISOString()}),false);
assert.ok(cache.save(scope,confirmStoryReply(pending,attemptId)));
assert.deepEqual(cache.read(scope),EMPTY_STORY_REPLY_DRAFT);
assert.ok(cache.save(scope,pending));cache.dropOwner(owner);
assert.deepEqual(cache.read(scope),EMPTY_STORY_REPLY_DRAFT);
assert.ok(cache.save(scope,pending));now=20000;
assert.deepEqual(cache.read(scope),EMPTY_STORY_REPLY_DRAFT);
assert.equal(cache.save(scope,pending),false);
assert.match(composer,/signedNativeStoryRepliesAccepted: boolean = false/);
assert.match(composer,/signedNativeStoryRepliesAccepted && nativePrivateStoryRepliesEnabled/);
assert.match(composer,/client\.send\(pair,attempt,ctrl.signal\)/);
assert.match(composer,/state.find\?\.abort\(\);state.write\?\.abort\(\);cache.dropOwner\(owner\)/);
assert.match(composer,/return \(\)=>\{ctrl\.abort\(\);if\(state.find===ctrl\)state.find=null;state.write\?\.abort\(\);/);
assert.match(composer,/ctrl.signal.aborted\|\|state.invalid\|\|!activeRef.current/);
assert.match(composer,/confirmStoryReply\(draftRef.current,receipt\)/);
assert.match(composer,/accessibilityLabel="Private Story reply"/);
assert.match(route,/renderPrivateReply=\{nativeStoryReplyReviewEnabled&&current.author_id!==uid/);
assert.match(route,/key=\{\x60\$\{uid\}:\$\{current.id\}\x60\}/);
assert.match(viewer,/renderPrivateReply\?\.\(tools&&safeToMount&&!busy\)/);
assert.match(viewer,/playbackPaused=paused\|\|held\|\|dragging\|\|tools/);
assert.match(viewer,/ProfileAvatar name=\{current.profiles\?\.display_name\|\|name\}/);
assert.match(viewer,/onMoveShouldSetPanResponderCapture/);
assert.doesNotMatch(composer,/\.from\(|\/share\b|AttachmentPicker|console\./);
console.log("PASS 34 native Story reply cache, expiry, retry, and viewer mount contracts");
