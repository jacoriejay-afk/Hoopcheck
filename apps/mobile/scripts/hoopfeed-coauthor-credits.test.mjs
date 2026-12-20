import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("accepted co-author credits use the authenticated reader, bounded post IDs, and default-off release gates",()=>{
 const hook=read("../src/native/useFeedCoauthors.ts"),native=read("../app/feed.tsx"),web=read("../../../app/feed/page.tsx");
 assert.match(hook,/new Set\(posts.filter\(id=>tagId\(id\)\)\)/);
 assert.match(hook,/index\+=25/);
 assert.match(hook,/readPostCollaborators\(client,origin,owner,controller.signal/);
 assert.match(hook,/controller.abort\(\)/);
 assert.match(hook,/result\?\.key===key/);
 assert.match(native,/identityTagsEnabled&&collaborationEnabled&&focused&&canRead&&blocksVerified/);
 assert.match(native,/inView&&coauthorNames\[post.id\]/);
 assert.match(web,/identityEnabled&&collaborations&&access&&commentMediaForeground&&user\?\.id===expectedOwner/);
 assert.match(web,/coauthorNames\[p.id\]/);
});
test("existing native invitation actions stay available without mention lookup, while creating still requires it",()=>{
 const feed=read("../app/feed.tsx");
 const visibility=feed.match(/const tagVisible=[^;]+/)?.[0]??"";
 assert.match(visibility,/identityTagsEnabled.*canRead.*blocksVerified/);
 assert.doesNotMatch(visibility,/mentionLookupEnabled/);
 assert.match(feed,/canCreate=\{Boolean\(mentionLookupEnabled&&tagPost\?\.author_id===uid&&canWrite\)\}/);
 for(const p of ["../components/IdentityTagPanel.tsx","../../../components/HoopFeedIdentityPanel.tsx"]){
  const panel=read(p);
  assert.match(panel,/result=await identityTagRequest/);
  assert.match(panel,/command.kind==="collaboration"[^;]*onChanged\?\.\(\)/);
 }
});
