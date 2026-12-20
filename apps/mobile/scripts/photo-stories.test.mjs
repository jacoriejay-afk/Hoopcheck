import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { readPhotoStories,publishPhotoStory,storyVisible,appendStoryPhoto,adjacentStoryId } from "../src/native/photoStories.ts";
import { ownStoryPhoto, createStoryPhotoHandoff } from "../src/native/storyPhotoHandoff.ts";
import { readFeedPhotoInMemory } from "../src/native/feedPhotoMemory.ts";
import { resolveStoryPhoto } from "../src/native/storyPhotoReference.ts";
const uid="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const now=new Date("2026-11-27T12:00:00Z"),id=n=>"33333333-3333-4333-8333-"+String(n).padStart(12,"0");
const photoRef="hoopfeed-private-images/"+uid+"/"+id(99)+".jpg";
const row=n=>({id:id(n),author_id:uid,body:"Training",image_url:photoRef,image_urls:[photoRef],status:"approved",video_url:null,post_kind:"story",community_visible:false,created_at:"2026-11-27T10:00:00Z",expires_at:"2026-11-28T10:00:00Z",profiles:{display_name:"Member"}});
function fixture(changed=false,beforeResponse=async()=>{}){
 const calls=[];let sessions=0;
 const db=createClient("https://fixture.supabase.co","fixture",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async input=>{
 const url=new URL(String(input));calls.push(url);await beforeResponse(url);
 if(url.pathname.endsWith("/feed_posts")&&url.searchParams.has("id"))return Response.json([row(70)].filter(item=>"eq."+item.id===url.searchParams.get("id")));
 if(url.pathname.endsWith("/feed_posts")&&url.searchParams.has("author_id"))return Response.json([row(70)].filter(item=>"eq."+item.author_id===url.searchParams.get("author_id")));
 if(url.pathname.endsWith("/feed_posts"))return Response.json([row(0),{...row(1),author_id:other,image_url:photoRef.replace(uid,other),image_urls:[photoRef.replace(uid,other)]},{...row(2),community_visible:true},{...row(3),expires_at:"2026-11-27T11:00:00Z"},{...row(4),post_kind:"discussion"},row(5),{...row(6),status:"pending"},{...row(7),image_urls:[photoRef,photoRef]},{...row(8),image_url:"https://example.test/photo.jpg",image_urls:["https://example.test/photo.jpg"]}]);
 if(url.pathname.endsWith("/user_blocks"))return Response.json([{blocked_id:other}]);
 if(url.pathname.endsWith("/feed_post_archives"))return Response.json([{post_id:id(5)}]);
 throw Error("Unexpected request");
 }}});
 db.auth.getSession=async()=>({error:null,data:{session:{user:{id:uid},access_token:changed&&sessions++?"changed":"token"}}});
 db.auth.getUser=async()=>({error:null,data:{user:{id:uid}}});
 return {db,calls};
}
test("read only approved follower-scoped unexpired photos, exclude archive and blocked rows",async()=>{
 const {db,calls}=fixture();const page=await readPhotoStories(db,uid,new AbortController().signal,undefined,now);
 assert.deepEqual(page.stories.map(x=>x.id),[id(0)]);
 assert.equal(calls[0].searchParams.get("post_kind"),"eq.story");assert.equal(calls[0].searchParams.get("community_visible"),"eq.false");
 assert.equal(calls[0].searchParams.get("expires_at"),"gt."+now.toISOString());
 assert.equal(calls.find(x=>x.pathname.endsWith("/user_blocks")).searchParams.get("blocker_id"),"eq."+uid);
 assert.equal(storyVisible(page.stories[0],Date.parse("2026-11-28T10:00:00Z")),false);
 await assert.rejects(readPhotoStories(fixture(true).db,uid,new AbortController().signal,undefined,now),/Account changed/);
 const wrong=fixture();wrong.db.auth.getUser=async()=>({error:null,data:{user:{id:other}}});
 await assert.rejects(readPhotoStories(wrong.db,uid,new AbortController().signal,undefined,now),/Verify your account/);
 assert.equal(wrong.calls.length,0);
});
test("Story block lookup starts before post rows arrive and still filters the result",async()=>{
 let releasePage,markBlocksStarted;
 const pageGate=new Promise(resolve=>{releasePage=resolve;});
 const blocksStarted=new Promise(resolve=>{markBlocksStarted=resolve;});
 const {db,calls}=fixture(false,async url=>{
  if(url.pathname.endsWith("/feed_posts"))await pageGate;
  if(url.pathname.endsWith("/user_blocks"))markBlocksStarted();
 });
 const signal=new AbortController().signal;
 const stories=readPhotoStories(db,uid,signal,undefined,now);
 let timer;
 try {
  await Promise.race([blocksStarted,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Block lookup waited for Story rows")),1000);})]);
  assert.equal(calls.some(url=>url.pathname.endsWith("/feed_post_archives")),false);
 } finally {clearTimeout(timer);releasePage();}
 assert.deepEqual((await stories).stories.map(story=>story.id),[id(0)]);
});
test("single photo publication sends explicit follower audience, no client expiry, and requires acknowledgement",async()=>{
 const photo={uri:"file:///private/photo.jpg",name:"photo.jpg",type:"image/jpeg",size:4,width:720,height:720};
 const args=["https://api.test",uid,"token","Training",photo,new AbortController().signal,async()=>new Blob(["data"],{type:"image/jpeg"})];
 const expiry=new Date(Date.now()+86400000).toISOString();
 assert.equal(await publishPhotoStory(...args,async(url,options)=>{
 assert.equal(String(url),"https://api.test/api/hoopfeed/moderate");assert.equal(options.headers.Authorization,"Bearer token");
 assert.equal(options.body.get("post_kind"),"story");assert.equal(options.body.get("audience"),"followers");
 assert.equal(options.body.has("expires_at"),false);assert.equal(options.body.has("video_path"),false);assert.equal(options.body.getAll("image").length,1);
 return Response.json({allowed:true,story_expires_at:expiry});
 }),expiry);
 await assert.rejects(publishPhotoStory(...args,async()=>Response.json({allowed:true})),/could not be confirmed/);
 await assert.rejects(publishPhotoStory(...args,async()=>Response.json({allowed:true,story_expires_at:new Date(Date.now()+172800000).toISOString()})),/could not be confirmed/);
 await assert.rejects(publishPhotoStory(...args.slice(0,6),async()=>new Blob(["data"],{type:"video/mp4"}),async()=>{throw Error("must not send");}),/valid JPEG/);
 await assert.rejects(publishPhotoStory(...args,async()=>Response.json({allowed:false,message:"Disabled"},{status:403})),/Disabled/);
});
test("native Stories stay default off and are separated from ordinary posts",()=>{
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8"),ui=readFileSync(new URL("../components/PhotoStories.tsx",import.meta.url),"utf8"),helper=readFileSync(new URL("../src/native/photoStories.ts",import.meta.url),"utf8");
 assert.match(helper,/EXPO_PUBLIC_HOOPCHECK_PHOTO_STORIES_ENABLED === "true"/);
 assert.match(helper,/EXPO_PUBLIC_HOOPCHECK_COMMUNITY_PHOTO_STORIES_ENABLED==="true"/);
 assert.match(feed,/post.post_kind !== "story"/);assert.match(feed,/storyOwner===uid && focused && canRead && blocksVerified/);
 assert.match(ui,/storyVisible\(row,now\)/);assert.match(ui,/FeedReport/);assert.match(ui,/onBlock\(current.author_id\)/);
 assert.doesNotMatch(ui,/FeedSharePanel|AsyncStorage|localStorage/);
});

test("photo story media reference rejects arbitrary URLs, other owners, traversal and multiple attachments",()=>{
 assert.ok(resolveStoryPhoto(uid,photoRef,[photoRef]));
 assert.equal(resolveStoryPhoto(other,photoRef,[photoRef]),false);
 for(const invalid of ["https://example.test/a.jpg","hoopfeed-private-images/"+uid+"/../"+id(99)+".jpg",photoRef+".mp4"])assert.equal(resolveStoryPhoto(uid,invalid,[invalid]),false);
 assert.equal(resolveStoryPhoto(uid,photoRef,[photoRef,photoRef]),false);
});

test("Story multipart supports the validated React Native file descriptor and browser Blob",()=>{
 const photo={uri:"file:///private/photo.jpg",name:"photo.jpg",type:"image/jpeg",size:4,width:720,height:720};
 const parts=[];const nativeForm={append:(...args)=>parts.push(args)};
 const descriptor={uri:photo.uri,name:photo.name,type:photo.type};
 appendStoryPhoto(nativeForm,photo,descriptor);assert.deepEqual(parts,[["image",descriptor]]);
 for(const invalid of [{...descriptor,uri:"https://example.test/photo.jpg"},{...descriptor,uri:"file:///private/other.jpg"},{...descriptor,name:"other.jpg"},{...descriptor,type:"image/png"},new Blob(["bad"],{type:"image/jpeg"})])assert.throws(()=>appendStoryPhoto(nativeForm,photo,invalid),/valid JPEG/);
 const browser=new FormData();appendStoryPhoto(browser,photo,new Blob(["data"],{type:"image/jpeg"}));assert.equal(browser.get("image").size,4);
 const adapter=readFileSync(new URL("../src/native/mediaSelection.ts",import.meta.url),"utf8");assert.match(adapter,/!file\.exists \|\| file\.size !== photo\.size/);
});

test("video draft uses independently gated private staging only; cannot publish or obtain a signed Story URL",()=>{
 const ui=readFileSync(new URL("../components/PhotoStories.tsx",import.meta.url),"utf8");
 const moderate=readFileSync(new URL("../../../app/api/hoopfeed/moderate/route.ts",import.meta.url),"utf8");
 const media=readFileSync(new URL("../../../app/api/hoopfeed/media/route.ts",import.meta.url),"utf8");
 assert.match(ui,/camera\?captureVideo\(\):chooseVideo\(\)/);
 assert.match(ui,/setVideoDraft\(result\);setPhoto\(null\)/);
 assert.match(ui,/EXPO_PUBLIC_HOOPCHECK_VIDEO_STORY_STAGING_ENABLED==="true"/);
 assert.match(ui,/await uploadStoryDraft\(/);
 assert.match(ui,/FeedVideo key=\{videoDraft.uri\}/);
 assert.match(ui,/!canWrite\|\|!photo\|\|videoDraft\|\|uncertain/);
 assert.match(ui,/disabled=\{!photo\|\|Boolean\(videoDraft\)\|\|busy\|\|uncertain\}/);
 assert.doesNotMatch(ui,/publishMediaPost|\/api\/hoopfeed\/video-upload/);
 assert.match(moderate,/if \(videoPath\) return NextResponse.json\(\{ allowed:false, message:"Video Stories are unavailable until visual and audio moderation is verified." \}, \{status:503\}\)/);
 assert.match(media,/post.post_kind === "story" && attachedKind === "video"/);
});

test("explicit web community flag admits only approved private photo Stories and retains default follower scope",async()=>{
 const {db,calls}=fixture();const page=await readPhotoStories(db,uid,new AbortController().signal,undefined,now,true);
 assert.deepEqual(page.stories.map(x=>x.id),[id(0),id(2)]);
 assert.equal(calls[0].searchParams.has("community_visible"),false);
 assert.equal(page.stories[1].audience,"community");
 const photo={uri:"browser-file",name:"photo.jpg",type:"image/jpeg",size:4,width:720,height:720};
 const args=["https://api.test",uid,"token","Training",photo,new AbortController().signal,async()=>new Blob(["data"],{type:"image/jpeg"})];
 await assert.rejects(publishPhotoStory(...args,async()=>{throw Error("must not send");},"community",false),/audience unavailable/);
 const expiry=new Date(Date.now()+86400000).toISOString();
 assert.equal(await publishPhotoStory(...args,async(_,options)=>{
   assert.equal(options.body.get("audience"),"community");
   assert.equal(options.body.has("expires_at"),false);
   return Response.json({allowed:true,story_expires_at:expiry});
 },"community",true),expiry);
});
test("cancelled publication acknowledgement is not reported as success",async()=>{
 const photo={uri:"browser-file",name:"photo.jpg",type:"image/jpeg",size:4,width:720,height:720};
 const controller=new AbortController();
 await assert.rejects(publishPhotoStory("https://api.test",uid,"token","Training",photo,controller.signal,async()=>new Blob(["data"],{type:"image/jpeg"}),async()=>{
  controller.abort();return Response.json({allowed:true,story_expires_at:new Date(Date.now()+86400000).toISOString()});
 }),/could not be confirmed/);
});
test("web Stories are separately default off, scoped to the live account, and use protected media and server expiry",()=>{
 const web=readFileSync(new URL("../../../components/HoopFeedPhotoStories.tsx",import.meta.url),"utf8");
 const feed=readFileSync(new URL("../../../app/feed/page.tsx",import.meta.url),"utf8");
 assert.match(web,/NEXT_PUBLIC_HOOPCHECK_PHOTO_STORIES_ENABLED === "true"/);
 assert.match(web,/userId !== uid/);assert.match(web,/request.current\?\.abort\(\)/);
 const webViewer=readFileSync(new URL("../../../components/HoopFeedStoryViewer.tsx",import.meta.url),"utf8");
 assert.match(web,/storyVisible\(row,now\)/);assert.match(web,/<HoopFeedStoryViewer key=\{current.id\} current=\{current\}/);
 assert.match(webViewer,/<HoopFeedPrivateMedia postId=\{current.id\} reference=\{current.video_url\|\|current.image_url\}/);
 assert.match(webViewer,/Date\.now\(\)>=Date\.parse\(current.expires_at\)/);
 assert.match(web,/HoopFeedReportAction/);assert.match(web,/blockNativeAccount/);
 assert.match(web,/eq\("author_id",uid\).eq\("post_kind","story"\)/);
 assert.match(feed,/r.post_kind !== "story"/);assert.match(feed,/<HoopFeedPhotoStories key=\{user.id\} uid=\{user.id\}/);
 assert.doesNotMatch(web,/localStorage|sessionStorage|createSignedUrl/);
});

 test("sequential navigation skips expired Stories and never wraps or revives a missing selection",()=>{
 const live={...row(0),expires_at:"2026-11-28T10:00:00Z"};
 const expired={...row(1),expires_at:now.toISOString()};
 const next={...row(2),expires_at:"2026-11-28T10:00:00Z"};
 const rows=[live,expired,next];
 assert.equal(adjacentStoryId(rows,live.id,1,now.getTime()),next.id);
 assert.equal(adjacentStoryId(rows,next.id,-1,now.getTime()),live.id);
 assert.equal(adjacentStoryId(rows,live.id,-1,now.getTime()),null);
 assert.equal(adjacentStoryId(rows,next.id,1,now.getTime()),null);
 assert.equal(adjacentStoryId(rows,expired.id,1,now.getTime()),null);
 assert.equal(adjacentStoryId(rows,id(42),1,now.getTime()),null);
 assert.equal(adjacentStoryId(rows,live.id,1,Date.parse(live.expires_at)),null);
 });
 test("web and native expose guarded Story navigation and recheck session before dispatch",()=>{
 const web=readFileSync(new URL("../../../components/HoopFeedPhotoStories.tsx",import.meta.url),"utf8");
 const native=readFileSync(new URL("../components/PhotoStories.tsx",import.meta.url),"utf8");
 const viewer=readFileSync(new URL("../components/HoopStoryViewer.tsx",import.meta.url),"utf8");
 assert.ok(viewer.includes(`label={canGoBack?"Previous Story":"Replay Story"} action={()=>advance(-1)}`));assert.ok(viewer.includes(`label="Next Story" action={()=>advance(1)}`));
 assert.match(viewer,/<StoryTapZone direction=\{-1\}[^\n]+<StoryTapZone direction=\{1\}/);
 assert.match(viewer,/onPress=\{\(\)=>\{if\(!longPressed\.current\)onAdvance\(direction\);\}\}/);
 assert.match(viewer,/if\(!mayNavigate\(\)\)return;\s*if\(direction===-1&&!canGoBack\)\{replayPhoto\(\);return;\}/);assert.match(viewer,/!navigated\.current&&!navigation\.current\.busy&&storyExpiryRemaining\(current\.expires_at,Date\.now\(\)\)>0/);assert.match(viewer,/move\(direction\)/);
 assert.match(native,/adjacentStoryId\(ordered,currentId,1,now\)/);assert.match(native,/const target=direction===1\?nextId:previousId;\s*if\(!target&&Platform\.OS!=="web"\)\{close\(\);return;\}\s*setSelected\(target\)/);
 const webViewer=readFileSync(new URL("../../../components/HoopFeedStoryViewer.tsx",import.meta.url),"utf8");
 assert.match(web,/if\(busy\|\|!current\)return false;[\s\S]*?const next=adjacentStoryId\(visible,current\.id,direction,timestamp\);\s*if\(!next\)return false;\s*setSelected\(next\)/);
 assert.match(webViewer,/disabled=\{busy\|\|!previous\} onClick=\{\(\)=>move\(-1,Date\.now\(\)\)\}/);
 assert.match(webViewer,/disabled=\{busy\|\|!next\} onClick=\{\(\)=>move\(1,Date\.now\(\)\)\}/);
 assert.match(web,/if\(live\.current&&request\.current===controller\)\{setRows\(\[\]\);setSelected\(null\);setCursor\(null\);\}/);
 assert.match(native,/currentSession\.data\.session\.access_token!==data\.session\.access_token/);
 });

test("social story rings only render authorized visible rows and preserve the guarded media viewer",()=>{
 const ui=readFileSync(new URL("../components/PhotoStories.tsx",import.meta.url),"utf8");
 assert.match(ui,/const visible=rows.filter\(row=>storyVisible\(row,now\)&&!blockedIds.includes\(row.author_id\)\)/);
 assert.match(ui,/data=\{groups\}[^\n]*renderItem=\{\(\{item:\[row,\.\.\.rest\]\}\)=>\{const name=/);
 assert.match(ui,/<HoopStoryRing selected=\{false\} animate=\{ringViewport\.animate\(row\.id\)\} viewed=\{\[row,\.\.\.rest\]\.every\(story=>viewed\.has\(story\.id\)\)\}>/);
 assert.match(ui,/<ProfileAvatar name=\{row.profiles\?\.display_name\|\|"HoopCheck member"\} size=\{50\} url=\{row.profiles\?\.avatar_url\}/);
 assert.match(ui,/!storyVisible\(row,Date.now\(\)\)\|\|blockedIds\.includes\(row.author_id\)/);
 assert.match(ui,/haptic\("tab"\);setSelected\(row\.id\)/);
 assert.match(ui,/const current=visible.find/);
 const view=readFileSync(new URL("../components/HoopStoryViewer.tsx",import.meta.url),"utf8");
 assert.match(ui,/<HoopStoryViewer key=\{`\$\{uid\}:\$\{current.id\}`\}/);
 assert.match(view,/<FeedMedia userId=\{uid\} postId=\{current.id\}/);
});

 test("HoopStories uses an authorized rail, full-screen viewer and guarded camera publication",()=>{
 const rail=readFileSync(new URL("../components/HoopStoriesRail.tsx",import.meta.url),"utf8"),home=readFileSync(new URL("../app/dashboard.tsx",import.meta.url),"utf8"),feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8"),ui=readFileSync(new URL("../components/PhotoStories.tsx",import.meta.url),"utf8"),cam=readFileSync(new URL("../components/MediaPostComposer.tsx",import.meta.url),"utf8");
 assert.ok(rail.includes("readPhotoStories(supabase,uid,abort.signal"));
 assert.ok(rail.includes("page?.owner===uid"));
 assert.doesNotMatch(home,/HoopStoriesRail|HoopStoriesHeld/);
 assert.ok(feed.includes("!photoStoriesEnabled||!uid||!canRead||!blocksVerified"));
 assert.ok(ui.includes('presentationStyle="fullScreen"'));

 const viewer=readFileSync(new URL("../components/HoopStoryViewer.tsx",import.meta.url),"utf8");
 assert.ok(viewer.includes("onStoryReady={markReady}"));
 assert.ok(ui.includes("<HoopStoryViewer key={`${uid}:${current.id}`}"));
 assert.ok(viewer.includes("storyVideoControls={videoControls}"));
 assert.ok(viewer.includes("playbackPaused=paused||held||dragging||tools||busy||!foreground||expired"));
 assert.ok(viewer.includes("playing=ready&&!playbackPaused"));
 assert.match(viewer,/const safeToMount=foreground&&!expired/);
 assert.match(viewer,/safeToMount\?<Animated\.View [^\n]+[\s]*<FeedMedia/);
 assert.match(viewer,/const deadline=setTimeout\(\(\)=>setExpired\(true\),storyExpiryRemaining\(current\.expires_at,Date\.now\(\)\)\)/);
 assert.doesNotMatch(viewer,/setInterval\(/);
 assert.ok(viewer.includes("if(video||!playing)return;"));
 assert.ok(viewer.includes("elapsed.current=Math.min(STORY_PHOTO_DURATION_MS,initial+performance.now()-started)"));
 const media=readFileSync(new URL("../components/FeedMedia.tsx",import.meta.url),"utf8");
 assert.ok(media.includes("story&&!video&&enabled&&uri&&loadedUri===uri&&!error)onStoryReady?.(postId)"));
 assert.ok(cam.includes("await publishPhotoStory("));
 assert.ok(cam.includes("storyUnconfirmed||storyPublished||publicationBlocked||originReviewRequired"));
 });

test("only rendered authorized exact Story media can create a private viewed receipt",()=>{
 const viewer=readFileSync(new URL("../components/HoopStoryViewer.tsx",import.meta.url),"utf8");
 const media=readFileSync(new URL("../components/FeedMedia.tsx",import.meta.url),"utf8");
 const video=readFileSync(new URL("../components/StoryVideo.tsx",import.meta.url),"utf8");
 assert.match(viewer,/storyId===current.id&&foreground&&Date.parse\(current.expires_at\)>Date.now\(\)/);
 assert.match(viewer,/recordStoryRailView\(uid,storyId,current.expires_at\)/);
 assert.match(media,/onDisplay=\{story\?recordDisplay:undefined\}/);
 assert.match(video,/onFirstFrameRender=\{onDisplay\}/);
 assert.doesNotMatch(video,/readyToPlay[\s\S]{0,60}onDisplay\(/);
 const proof=media.slice(media.indexOf("const recordDisplay="),media.indexOf("let active = true"));
 assert.match(proof,/storyGrant.current!==grant\|\|latest.error\|\|latest.data.session\?\.user.id!==userId/);
 assert.match(proof,/sameAuthSessionToken\(grant.token,latest.data.session.access_token\)/);
 assert.match(proof,/grant.expiresAt<=Date.now\(\)\|\|AppState.currentState!=="active"/);
 assert.match(proof,/onStoryDisplayed\(postId\)/);
 assert.match(proof,/if\(displayReceipt.current===attempt\)displayReceipt.current=\{\.\.\.attempt,status:"recorded"\}/);
 assert.match(proof,/if\(displayReceipt.current===attempt\)displayReceipt.current=null/);
 assert.doesNotMatch(media,/AsyncStorage|localStorage/);
 assert.match(viewer,/message\?<Text accessibilityLiveRegion="polite"/);
});

test("the authorized rail preserves one Your Story tile and exposes scoped retry and creation",()=>{
 const rail=readFileSync(new URL("../components/HoopStoriesRail.tsx",import.meta.url),"utf8");
 assert.match(rail,/orderStoryRail\(authors,uid,firstUnseen\)/);
 assert.match(rail,/data=\{railRows\}[^\n]*ListHeaderComponent=/);
 assert.match(rail,/testID="hoopstories-your-story"[^>]*onPress=\{ownStory\?\(\)=>openStory\(ownStory\):create\}/);
 assert.match(rail,/ownStory&&canWrite\?<Pressable testID="hoopstories-create-more"/);
 assert.match(rail,/appActive&&failed\?<Pressable testID="hoopstories-rail-retry"/);
 assert.match(rail,/readPhotoStories\(supabase,uid,abort.signal/);
 assert.match(rail,/!storyVisible\(row,time\)\|\|blockedIds\.includes\(row.author_id\)/);
 assert.match(rail,/onPress=\{\(\)=>openStory\(unseen\?\?row\)\}/);
 assert.doesNotMatch(rail,/AsyncStorage|localStorage|createSignedUrl/);
});

test("held HoopStories stays discoverable to authorized readers without a data request",()=>{
 const home=readFileSync(new URL("../app/dashboard.tsx",import.meta.url),"utf8");
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 const held=readFileSync(new URL("../components/HoopStoriesHeld.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(home,/HoopStoriesRail|HoopStoriesHeld/);
 assert.match(feed,/!photoStoriesEnabled && !reels && !savedOnly && !exploring && uid && focused && canRead && blocksVerified \?[^\n]*<HoopStoriesHeld/);
 assert.match(feed,/photoStoriesEnabled && !reels && !savedOnly && !exploring && uid && focused && canRead && blocksVerified \?[^\n]*<HoopStoriesRail/);
 assert.match(held,/Not available in this version\./);
 assert.doesNotMatch(held,/Pressable|onPress|supabase|fetch\(|router/);
});

test("the native Story viewer uses the already-visible author's avatar with the shared safe fallback",()=>{
 const viewer=readFileSync(new URL("../components/HoopStoryViewer.tsx",import.meta.url),"utf8");
 const avatar=readFileSync(new URL("../components/ProfileAvatar.tsx",import.meta.url),"utf8");
 assert.match(viewer,/import \{ProfileAvatar\} from "\.\/ProfileAvatar"/);
 assert.match(viewer,/accessibilityElementsHidden[^\n]+aria-hidden=\{true\}>\s*<ProfileAvatar name=\{current\.profiles\?\.display_name\|\|"HoopCheck member"\} size=\{32\} url=\{current\.profiles\?\.avatar_url\}/);
 for(const component of ["HoopStoriesRail","PhotoStories"]){
  const rail=readFileSync(new URL("../components/"+component+".tsx",import.meta.url),"utf8");
  assert.match(rail,/<ProfileAvatar name=\{row\.profiles\?\.display_name\|\|"HoopCheck member"\} size=\{50\} url=\{row\.profiles\?\.avatar_url\}/);
 }
 assert.doesNotMatch(viewer,/\.from\(|\.rpc\(|\bfetch\(/);
 assert.match(avatar,/safeAvatar\(url\)/);
 assert.match(avatar,/AvatarFallback name=\{name\}/);
});


test("Story photo actions require a live owner photo and a matching account-scoped handoff", () => {
 const start = Date.parse("2026-11-27T13:00:00Z");
 const row = { author_id: uid, id: id(3), image_url: photoRef, expires_at: new Date(start+600000).toISOString() };
 const photo = ownStoryPhoto(uid,row,start);
 assert.ok(photo);
 assert.equal(ownStoryPhoto(other,row,start),null);
 assert.equal(ownStoryPhoto(uid,{...row,video_url:"video"},start),null);
 assert.equal(ownStoryPhoto(uid,{...row,image_url:"https://elsewhere.test/photo.jpg"},start),null);
 const handoff = createStoryPhotoHandoff();
 handoff.stage("opaque",photo,start);
 assert.equal(handoff.read("opaque",other,start),null);
 assert.equal(handoff.read("other",uid,start),null);
 assert.deepEqual(handoff.read("opaque",uid,start),photo);
 handoff.clear("opaque",other);
 assert.deepEqual(handoff.read("opaque",uid,start+299999),photo);
 assert.equal(handoff.read("opaque",uid,start+300000),null);
 handoff.stage("opaque",photo,start);
 handoff.clear("opaque",uid);
 assert.equal(handoff.read("opaque",uid,start),null);
});

test("Story photo copy creation obeys the lower byte limit even without a content length", async () => {
 const valid = new Uint8Array([0xff,0xd8,0xff,0x00]);
 const response = bytes => async (uri,options) => {
  assert.equal(options.redirect,"error");
  assert.equal(options.credentials,"omit");
  return new Response(bytes,{headers:{"content-type":"image/jpeg"}});
 };
 const signal = new AbortController().signal;
 const copy = await readFeedPhotoInMemory("https://storage.test/photo.jpg",signal,response(valid),4);
 assert.equal(copy.size,4);
 await assert.rejects(readFeedPhotoInMemory("https://storage.test/photo.jpg",signal,response(valid),3),/unavailable/);
});

test("the Story dismissal happens before Chat handoff and Chat stages the photo for explicit sending", () => {
 const story=readFileSync(new URL("../components/PhotoStories.tsx",import.meta.url),"utf8");
 const viewer=readFileSync(new URL("../components/HoopStoryViewer.tsx",import.meta.url),"utf8");
 const chat=readFileSync(new URL("../app/messages.tsx",import.meta.url),"utf8");
 assert.match(story,/visible=\{!chatTicket\}[\s\S]*?onDismiss=\{chatTicket\?openChat:undefined\}/);
 assert.match(story,/removal=\{confirming\?/);
 assert.match(viewer,/Math.max\(insets.top, screenInsets.top\)/);
 assert.match(viewer,/testID="story-remove-confirmation"/);
 assert.match(viewer,/const busy = operationBusy \|\| Boolean\(removal\)/);
 const attach=chat.slice(chat.indexOf("async function attachStoryPhoto"),chat.indexOf("async function sendVoice"));
 assert.match(attach,/selected.status !== "accepted"/);
 assert.match(attach,/await verifyChatPeer\(userId,peer,signal\)/);
 assert.match(attach,/prepareAttachmentMessage/);
 assert.match(attach,/attempted:false/);
 assert.doesNotMatch(attach,/deliverPendingMedia|sendAttachmentMessage/);
});

test("opening Your Story is independent of the network page and addition keeps a separate control",async()=>{
 const {db,calls}=fixture(),signal=new AbortController().signal;
 const network=await readPhotoStories(db,uid,signal,undefined,now);
 assert.equal(network.stories.some(story=>story.id===id(70)),false);
 const own=await readPhotoStories(db,uid,signal,undefined,now,false,false,{own:true});
 assert.deepEqual(own.stories.map(story=>story.id),[id(70)]);
 const exact=await readPhotoStories(db,uid,signal,undefined,now,false,false,{id:id(70)});
 assert.deepEqual(exact.stories.map(story=>story.id),[id(70)]);
 assert.equal((await readPhotoStories(db,uid,signal,undefined,now,false,false,{id:id(71)})).stories.length,0);
 assert.ok(calls.some(url=>url.searchParams.get("id")==="eq."+id(70)));
 const rail=readFileSync(new URL("../components/HoopStoriesRail.tsx",import.meta.url),"utf8");
 assert.match(rail,/ownStory\?\(\)=>openStory\(ownStory\):create/);
 assert.match(rail,/hoopstories-create-more[^\n]*onPress=\{create\}/);
 const viewer=readFileSync(new URL("../components/PhotoStories.tsx",import.meta.url),"utf8");
 assert.match(viewer,/readPhotoStories[^\n]*,\{id\}\)/);
 assert.match(viewer,/stories\.some\(row=>row\.id===id&&storyVisible\(row\)&&!verifiedBlocks\.current\.includes\(row\.author_id\)\)\)setSelected\(id\)/);
});
