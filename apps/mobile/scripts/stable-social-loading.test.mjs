import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {studioReelReadOutcome} from "../src/native/studioPublishedReels.ts";
const source=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("Feed reserves inert header space while block status is verified",()=>{
 const feed=source("../app/feed.tsx");
 const placeholder=feed.slice(feed.indexOf("/* Reserve the header footprint"),feed.indexOf("{listTopics.length?"));
 assert.match(placeholder,/canRead&&!blocksVerified&&!blockedCreators.failed/);
 assert.doesNotMatch(placeholder,/Pressable|onPress|ownerName|blockedCreators.ids/);
 assert.match(feed,/canRead && blocksVerified \? <View[^\n]+<HoopStoriesRail/);
});
test("Story rail keeps a stable footprint without retaining old media",()=>{
 const rail=source("../components/HoopStoriesRail.tsx");
 assert.match(rail,/minHeight:94/);
 assert.match(rail,/storyPage===null&&!canWrite/);
 assert.match(rail,/setPage\(null\);setFailed\(false\)/);
});
test("Profile counts reserve inert footprint until owner-scoped verification settles",()=>{
 const profile=source("../app/account.tsx");
 assert.match(profile,/stats\?\.owner===account\.user\.id&&activeScreen&&stats\.role===account\.user\.accountType&&stats\.canRead===Boolean\(account\.features\.canReadHoopFeed\)/);
 const placeholder=profile.slice(profile.indexOf('accessibilityLabel={statsSettled===statsScope'),profile.indexOf('{stats?.owner===account.user.id&&activeScreen&&stats.role===account.user.accountType&&stats.teams'));
 assert.match(placeholder,/busy:statsSettled!==statsScope/);
 assert.doesNotMatch(placeholder,/onPress|stats\.posts|stats\.reviews/);
});
test("Creator no-results claims require successful current-scope completion",()=>{
 const published=source("../components/CreatorPublishedReels.tsx");
 assert.match(published,/const readScope=JSON.stringify\(\[owner,active,allowed,canManage,pilot,refresh\]\)/);
 assert.match(published,/const outcome=studioReelReadOutcome\(allowed,catalogRead,receiptRead.status\)/);
 assert.match(published,/if\(outcome.complete\)setSettledScope\(readScope\)/);
 assert.match(published,/if\(outcome.playbackPaused\)setPausedScope\(readScope\)/);
 assert.match(published,/trueEmpty=[^;]+settledScope===readScope[^;]+&&!playbackPaused/);
 assert.match(published,/visible.length===0&&!playbackPaused/);
 const ready={status:"fulfilled",value:{configured:true,posts:[]}},paused={status:"fulfilled",value:{configured:false,posts:[]}},failed={status:"rejected",reason:Error("offline")};
 assert.deepEqual(studioReelReadOutcome(true,ready,"fulfilled"),{complete:true,playbackPaused:false});
 assert.deepEqual(studioReelReadOutcome(true,ready,"rejected"),{complete:false,playbackPaused:false});
 assert.deepEqual(studioReelReadOutcome(true,failed,"fulfilled"),{complete:false,playbackPaused:false});
 assert.deepEqual(studioReelReadOutcome(true,paused,"fulfilled"),{complete:false,playbackPaused:true});
 assert.match(published,/copy\(offline\?"noSavedReels":!\(allowed\|\|canManage\)\?"reelStatusesUnavailable":settledScope===readScope\?"noReels":notice\?"reelStatusesUnchecked":"loadingReelStatuses"\)/);
 assert.match(published,/latest\.data\.session\.access_token!==token/);
 const local=source("../components/CreatorReelDraftShelf.tsx");
 assert.match(local,/!earlier&&!savedPhoto&&!local\?\.drafts\.length&&\(!local\|\|earlierStatus!=="ready"\|\|photoStatus!=="ready"\|\|local\.unavailable\)/);
 assert.match(local,/!local\|\|earlierStatus==="pending"\|\|photoStatus==="pending"\?copy\("openingDrafts"\)/);
 assert.match(local,/local\.unavailable\|\|earlierStatus==="failed"\|\|photoStatus==="failed"\?copy\("draftsUnread"\)/);
});
