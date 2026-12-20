import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("Home publishes the three section results together after one identity check",()=>{
 const source=read("../components/HomeCourtside.tsx");
 const section=source.slice(source.indexOf("async function loadSection"),source.indexOf("const [teams,gameData,postData]"));
 assert.doesNotMatch(section,/setSnapshot|auth.getSession/);
 const commit=source.slice(source.indexOf("const [teams,gameData,postData]"),source.indexOf("const verified=active"));
 assert.equal((commit.match(/auth\.getSession/g)||[]).length,1);
 assert.match(commit,/after\.data\.session\?\.access_token !== token/);
 assert.match(commit,/teams:teams===null[^\n]+games:gameData,posts:postData/);
});
test("DM badge backs off when a verified server denies access, without treating it as permission",()=>{
 const source=read("../src/native/useHoopChatUnread.ts");
 assert.match(source,/Date\.now\(\)<deniedUntil/);
 assert.match(source,/error instanceof DirectMessageAccessUnavailable\)deniedUntil=Date\.now\(\)\+5\*60_000/);
 assert.match(source,/setDirect\(null\)/);
});
test("anonymous follower count is not requested and counts stay hidden when signed out",()=>{
 const source=read("../../../components/FollowButton.tsx");
 assert.match(source,/user && \(showCount \|\| onCountChange\) \? supabase\.rpc\("get_follow_count"/);
 assert.match(source,/showCount && signedIn && <Link/);
});
