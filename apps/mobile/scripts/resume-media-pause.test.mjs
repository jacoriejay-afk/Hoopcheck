import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {boundedResumePosition} from "../src/native/mediaResumePosition.ts";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("only finite bounded numeric offsets can resume; revoked/missing duration not invented",()=>{
 assert.equal(boundedResumePosition(3,10),3);assert.equal(boundedResumePosition(10,10),9.95);
 for(const [offset,duration] of [[NaN,10],[Infinity,10],[-1,10],[10,8],[3,0],[3,Infinity],[3,100000]])assert.equal(boundedResumePosition(offset,duration),null);
});
test("Reel remount reauthorizes exact remembered ID, seeks once ready, and stays paused",()=>{
 const reels=read("components/CuratedReels.tsx"),feed=read("app/feed.tsx");
 assert.match(reels,/const \[resumeTarget\]=useState\(resumeReel\?\?null\)/);
 assert.match(reels,/readNativeReelCatalog\([^\n]+requestedTarget\)/);
 assert.match(reels,/linkedReelOrder\(eligibleCuratedReels\([^\n]+requestedTarget\)/);
 assert.match(reels,/initialPaused=\{resumeTarget===item.id\}/);
 assert.match(reels,/if \(playing && !holding && !backgroundedRef.current && canUseSelectedReel/);
 assert.match(reels,/state === "background" && selected\) \{ backgroundedRef.current = true; setPlaying\(false\); silence\(\)/);
 assert.match(reels,/state === "active" && backgroundedRef.current\) \{ silence\(\); return; \}/);
 assert.match(reels,/boundedResumePosition\(player.currentTime,player.duration\)/);
 assert.match(reels,/if\(initialPaused&&target!==null&&target>0\)\{try\{player.seekBy/);
 assert.match(feed,/reelResume\?\.owner===uid&&reelResume.entry===\(requestedReel\?\?null\)/);
});
test("Story offset is scoped to the reauthorized exact item and playback waits for user",()=>{
 const viewer=read("components/HoopStoryViewer.tsx"),stories=read("components/PhotoStories.tsx"),video=read("components/StoryVideo.tsx"),feed=read("app/feed.tsx");
 assert.match(viewer,/\[paused,setPaused\]=useState\(initialPaused\)/);
 assert.match(viewer,/if\(state==="background"\)\{backgrounded.current=true;setPaused\(true\)/);
 assert.match(viewer,/onResumePosition\?\.\(current.id,position\)/);
 assert.match(stories,/initialPaused=\{pausedEntry===current.id\} initialPosition=\{pausedEntry===current.id\?pausedOffset:0\}/);
 assert.match(stories,/stories.some\(row=>row.id===id&&storyVisible\(row\)&&!verifiedBlocks.current.includes\(row.author_id\)\)/);
 assert.match(video,/boundedResumePosition\(latest.current.initialPosition\?\?0,player.duration\)/);
 assert.match(video,/storyExpiryRemaining\(latest.current.expiresAt,Date.now\(\)\)>0\)\{try\{player.seekBy/);
 assert.match(feed,/storyResume\?\.owner===uid\?storyResume.id:initialStoryId/);
 assert.match(feed,/setStoryResume\(null\);setReelResume\(null\)/);
 assert.doesNotMatch(feed.slice(feed.indexOf("// In-memory logical selectors only"),feed.indexOf("const [storyRailRevision")),/AsyncStorage|writeResumeRecord|takeResumeRecord|\.uri|access_token/);
});
