import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
import {scopedFanCommentTarget,scopedFanCommentArgs,scopedFanCommentUrl} from "../lib/social/scoped-fan-comment-link.ts";
const ids=Array.from({length:5},(_,i)=>`${i+1}1111111-1111-4111-a111-111111111111`);
const [clubId,groupId,userId,post,comment]=ids;
const member={directory:"women",clubId,groupId,userId,member:true};
test("scoped club URLs preserve directory and exact opaque IDs",()=>{
 const suffix=`?fanGroup=${groupId}&fanPost=${post}&fanComment=${comment}`;
 assert.equal(scopedFanCommentUrl(member,post,comment),`https://hoopcheck.online/womens/${clubId}`+suffix);
 assert.equal(scopedFanCommentUrl({...member,directory:"men"},post,comment),`https://hoopcheck.online/teams/${clubId}`+suffix);
 assert.equal(scopedFanCommentTarget([groupId],post,comment),null);
});
test("unproved membership does not produce a usable scope or share URL",()=>{
 assert.equal(scopedFanCommentArgs({...member,member:false}),null);
 assert.equal(scopedFanCommentUrl({...member,directory:"other"},post,comment),null);
 assert.equal(scopedFanCommentUrl(member,post,"../../other"),null);
 assert.deepEqual(scopedFanCommentArgs(member),{p_directory:"women",p_club:clubId,p_group:groupId});
});
test("comment actions stay separately gated on mounted member histories",async()=>{
 const {readFile}=await import("node:fs/promises");
 for(const [path,env] of [["components/ScopedFanGroupHistory.tsx","NEXT_PUBLIC"],["apps/mobile/components/ScopedFanGroupHistory.tsx","EXPO_PUBLIC"]]){
  const source=await readFile(new URL("../"+path,import.meta.url),"utf8");
  assert.match(source,new RegExp(`checksEnabled=historyEnabled&&process\\.env\\.${env}_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED==="true"`));
  assert.match(source,/!checksEnabled\|\|!membership\.member\|\|!target/);
  assert.match(source,/target\.group!==membership\.groupId\.toLowerCase\(\)/);
  assert.match(source,/readExactScopedFanComment\(supabase,userId/);
 }
});

test("Metro watches the narrow shared comment-link module directory",()=>{
 const metro=readFileSync(new URL("../apps/mobile/metro.config.js",import.meta.url),"utf8");
 assert.match(metro,/path\.resolve\(__dirname, "\.\.\/\.\.\/lib\/social"\)/);
});
