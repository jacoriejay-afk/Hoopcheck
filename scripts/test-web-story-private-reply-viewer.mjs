import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const from=path=>readFile(new URL(path,import.meta.url),"utf8");
const [composer,panel,viewer,lib]=await Promise.all([
 "../components/HoopFeedStoryReplyComposer.tsx",
 "../components/HoopFeedPhotoStories.tsx",
 "../components/HoopFeedStoryViewer.tsx",
 "../lib/hoopfeed/private-story-reply.ts",
].map(from));
// Source hold: an env-only change cannot expose the web composer.
assert.match(composer,/signedWebStoryRepliesAccepted: boolean = false/);
assert.match(composer,/signedWebStoryRepliesAccepted && webPrivateStoryRepliesEnabled/);
assert.match(composer,/privateStoryReplyClient\(supabase, "web"\)/);
assert.match(lib,/webPrivateStoryRepliesEnabled =\s*\n?\s*process\.env\.NEXT_PUBLIC_HOOPCHECK_STORY_PRIVATE_REPLIES_ENABLED === "true"/);
// Same DM-2-only write path and draft discipline as the native composer.
assert.match(composer,/client\.accepted\(projection, ctrl\.signal\)/);
assert.match(composer,/client\.send\(pair, attempt, ctrl\.signal\)/);
assert.match(composer,/startStoryReply\(draftRef\.current, \(\) => crypto\.randomUUID\(\)\)/);
assert.match(composer,/confirmStoryReply\(draftRef\.current, receipt\)/);
assert.match(composer,/state\.find\?\.abort\(\); state\.write\?\.abort\(\); cache\.dropOwner\(owner\)/);
assert.match(composer,/createStoryReplyDraftCache|StoryReplyDraftCache/);
assert.match(composer,/if \(!webStoryReplyReviewEnabled \|\| !active \|\| !pair \|\| !sameReplyScope\(pair, scope\)\) return null;/);
assert.match(composer,/accessibility|aria-label="Private Story reply"/);
assert.match(composer,/"Reply not confirmed\. Retry the same draft\."/);
assert.match(composer,/"Private reply sent\."/);
assert.doesNotMatch(composer,/player_contact_messages|\.from\("messages"\)|hoop_dm_send|Share/);
// Mount: non-own Stories only, exact scope projection, per-Story key, panel-owned cache.
assert.match(panel,/const \[replyDrafts\]=useState\(createStoryReplyDraftCache\);/);
assert.match(panel,/<HoopFeedStoryReplyComposer key=\{`\$\{uid\}:\$\{current\.id\}`\} active=\{!busy\} cache=\{replyDrafts\} scope=\{\{owner:uid,author:current\.author_id,story:current\.id,expiresAt:current\.expires_at\}\} onEngagementChange=\{setReplyHold\}\/>/);
assert.match(panel,/current\.author_id===uid\?<button type="button" disabled=\{busy\} onClick=\{\(\)=>void remove\(current\)\}>Remove Story<\/button>:<>/);
// Playback holds while the viewer is composing, mirroring the native tools pause.
assert.match(panel,/holdPaused=\{replyHold\}/);
assert.match(viewer,/holdPaused\?: boolean;/);
assert.match(viewer,/const paused = manualPause \|\| pressed \|\| busy \|\| Boolean\(holdPaused\);/);
assert.match(composer,/onEngagementChange\?\.\(engaged\)/);
console.log("PASS web Story reply composer source-hold, DM-2 path, draft, mount and pause contracts");
