import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const read = p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("Chat avoids showing empty and error states together and hides inbox actions inside a thread",()=>{
 const chat=read("../app/messages.tsx");
 assert.match(chat,/!opened&&effectiveFilter!=="groups"&&!inboxPending&&!offline&&!error&&!matchingThreads.length/);
 assert.match(chat,/!opened \? <View testID="hoopchat-inbox-heading"/);
 assert.match(chat,/!opened&&effectiveFilter!=="groups"&&serverInboxEnabled&&\(requests.length>0\|\|serverPage>1/);
 assert.match(chat,/!opened&&effectiveFilter!=="groups"&&!serverInboxEnabled&&\(requests.length>0\|\|inboxMore\)/);
 assert.match(chat,/accessibilityLabel=\{words.back\}/);
 assert.match(chat,/ConversationSafety/);
});
test("Account retains one Settings entry and private tools live only there",()=>{
 const account=read("../app/account.tsx"),settings=read("../app/settings.tsx");
 assert.equal((account.match(/router.push\("\/settings"\)/g)||[]).length,1);
 assert.match(account,/testID="account-open-settings"/);
 for(const label of ["Manage membership","Two-factor authentication","Privacy Request Center","signOutDevice"]){
   assert.ok(settings.includes(label),label);
   assert.ok(!account.includes(label),label);
 }
 assert.match(settings,/revokeNativeChatPushBeforeSignOut[(][)]/);
});

test("Social rows preserve real actions and owner scoped counts",()=>{
 const feed=read("../app/feed.tsx"),account=read("../app/account.tsx"),chat=read("../app/messages.tsx");
 assert.match(feed,/testID="feed-social-composer"/);
 assert.match(feed,/testID="feed-social-actions"/);
 assert.match(feed,/avatar_moderation_status === "approved"/);
 assert.match(account,/stats\?\.owner===account\.user\.id/);
 assert.match(account,/account\.features\.canReadHoopFeed\?<CourtCardPress[^\n]*testID="profile-posts-link"[^\n]*setOpenPostsFor\(/);
 assert.match(account,/!offline&&account\.features\.canReadHoopFeed&&openPostsFor===account\.user\.id\?<View[^\n]*<NativeProfilePosts[^\n]*viewerId=\{account\.user\.id\} profileId=\{account\.user\.id\} active=\{activeScreen\}/);
 assert.match(account,/title="View my posts in HoopFeed"[^\n]*collection:"mine"/);
 assert.match(chat,/testID="hoopchat-thread-heading"/);
 assert.match(chat,/accessibilityLabel=\{ft\("Write a message…"\)\}/);
 assert.match(chat,/disabled=\{sending\|\|offline\|\|!draft\.trim\(\)\}/);
});
