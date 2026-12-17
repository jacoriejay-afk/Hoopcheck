import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("focused posts use one exact protected query and hide navigation only in focused mode",()=>{
  const feed=read("../app/feed.tsx");
  assert.match(feed,/params:\{post:post.id,focus:"1"\}/);
  assert.match(feed,/useNativeChromeHidden\(focusedPost \|\| \(immersive && canRead\)\)/);
  assert.match(feed,/focusedPost \? posts\.filter\(post=>post\.id===linkedId\)/);
  assert.match(feed,/focusedPost \? Promise\.resolve\(\{posts:\[\] as FeedPost\[\],next:null\}\)/);
  assert.match(feed,/&& linkedId \? readSharedFeedPost\(supabase, uid, linkedId\)/);
});
test("full-screen photos reuse the scoped grant and respect Reduce Motion",()=>{
  const media=read("../components/FeedMedia.tsx");
  assert.match(media,/viewerOpen=immersive&&!video&&enabled&&viewerIdentity===mediaIdentity/);
  assert.match(media,/source\?\.identity===mediaIdentity\?source\.uri:null/);
  assert.match(media,/presentationStyle="fullScreen" animationType=\{reduced\?"none":"fade"\}/);
  assert.match(media,/source=\{\{uri\}\} autoplay=\{!reduced\} cachePolicy="none"/);
  assert.match(media,/onRequestClose=\{closeViewer\}/);
  assert.match(media,/URL\.revokeObjectURL/);
});
test("comments keep their rows during paging and have one request per post",()=>{
  const feed=read("../app/feed.tsx");
  assert.match(feed,/commentRequests\.current\.has\(postId\)\) return/);
  assert.match(feed,/variant="comments"/);
  assert.match(feed,/page\?\.loading && page\.rows\.length/);
  const row=feed.slice(feed.indexOf("renderItem={({ item: post, target })"),feed.indexOf("ListFooterComponent"));
  assert.doesNotMatch(row,/feed-comment-thread|renderCommentThread/);
  assert.match(row,/openCommentThread\(post.id,cell\)/);
  assert.match(feed,/const post=commentPost;/);
  assert.match(feed,/const commentThread=<Sheet open=\{Boolean\(post\)\}/);
  assert.match(feed,/\{commentThread\}/);
  assert.match(feed,/\{post \? <View testID="feed-comment-thread"/);
  assert.match(feed,/<BottomSheetTextInput editable=\{canWrite\}/);
  assert.match(feed,/const commentPost=commentPanel\?\.scope===scope&&canRead&&blocksVerified&&!reels\?displayPosts\.find/);
  assert.match(feed,/const checkPost=commentPost\?\.id/);
  assert.match(feed,/useCommentChecks\(supabase,"hoopfeed",uid,checkPost,checkRows\.map/);
  assert.doesNotMatch(feed,/setCheckPost\(/);
  const sheet=read("../components/Sheet.tsx");
  assert.match(sheet,/enablePanDownToClose=\{canDrag\}/);
  assert.match(sheet,/enableContentPanningGesture=\{false\}/);
  assert.match(feed,/page\.rows\.length\?page\.offset:0/);
});
test("HoopGroups timeline keeps reply and safety actions gated on approved posts",()=>{
  const groups=read("../components/HoopGroupsChannels.tsx");
  assert.match(groups,/approved && !own\?<Pressable[^\n]+onPress=\{\(\)=>actions\(post\)\}/);
  assert.match(groups,/approved && repliesEnabled\?<View/);
  assert.match(groups,/Pending review · visible only to you/);
});
