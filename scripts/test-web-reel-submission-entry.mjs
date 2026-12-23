import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("web HoopFeed exposes Submit as Reel only for the player's own permanent video posts",()=>{
 const web=source("app/feed/page.tsx");
 // One shared eligibility expression drives both post menus: submissions
 // flag on, viewer is a player, the post is the viewer's own, carries a
 // video, is permanent, is not a Story and is not a share. The database
 // workspace re-proves every condition; this gate only controls visibility.
 assert.match(web,/const reelSubmit=process\.env\.NEXT_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED==="true"&&profile\?\.account_type==="player"&&p\.author_id===user\.id&&Boolean\(p\.video_url\)&&p\.expires_at===null&&p\.post_kind!=="story"&&!p\.shared_post_id;/);
 // The own-post "More post actions" menu carries the entry ahead of Delete.
 assert.match(web,/hc-feed-post-more__menu">\{reelSubmit&&<button type="button" onClick=\{\(\)=>\{window\.location\.assign\("\/reel-submissions\?post="\+encodeURIComponent\(p\.id\)\);\}\}>Submit as Reel<\/button>\}/);
 // The quick-actions group carries the same entry.
 assert.match(web,/aria-label="Quick post actions"[\s\S]*?\{reelSubmit&&<button type="button" className="btn dark" onClick=\{\(\)=>\{setQuickPost\(null\);window\.location\.assign\("\/reel-submissions\?post="\+encodeURIComponent\(p\.id\)\);\}\}>Submit as Reel<\/button>\}/);
 // The entry only navigates to the gated workspace; the feed never calls
 // the submission RPC itself.
 assert.doesNotMatch(web,/reel_submission_execute/);
});

test("the Reel workspace keeps the consent gate and the exact consent line",()=>{
 const workspace=source("app/reel-submissions/ReelWorkspace.tsx");
 assert.match(workspace,/I own this video or have permission to post it\./);
 assert.match(workspace,/disabled=\{!consent\|\|busy\} onClick=\{\(\)=>void run\("submit",row\.post_id\)\}/);
});
