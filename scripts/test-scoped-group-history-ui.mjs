import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("history UI is separately default-off and tied to confirmed membership",()=>{
 for(const [base,env] of [["components","NEXT_PUBLIC"],["apps/mobile/components","EXPO_PUBLIC"]]){
  const read=name=>readFileSync(new URL("../"+base+"/"+name+".tsx",import.meta.url),"utf8");
  const history=read("ScopedFanGroupHistory"),membership=read("ScopedFanGroupMembership");
  assert.ok(history.includes("process.env."+env+"_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED===\"true\"&&process.env."+env+"_FAN_GROUP_SCOPED_HISTORY_ACCEPTED===\"true\""));
  assert.ok(history.includes("pending.current?.abort()"));
  assert.ok(history.includes("pending.current===c&&!c.signal.aborted"));
  assert.ok(history.includes("requestScopedHistory({enabled:historyEnabled"));
  assert.ok(membership.includes("snapshot?.member&&!busy&&<ScopedFanGroupHistory"));
  assert.ok(membership.includes("key={snapshot.userId+\":\"+snapshot.directory+\":\"+snapshot.clubId+\":\"+snapshot.groupId}"));
  assert.ok(!history.includes("dangerouslySetInnerHTML"));
 }
});

test("member feed opens the first authorized page directly, preserves exact comment links, and makes no club authorship claim",()=>{
 for(const base of ["components","apps/mobile/components"]){
  const source=readFileSync(new URL("../"+base+"/ScopedFanGroupHistory.tsx",import.meta.url),"utf8");
  assert.match(source,/if\(!historyEnabled\|\|!membership\.member\)return null/);
  assert.match(source,/membership\.directory,membership\.clubId,membership\.groupId,membership\.userId/);
  assert.match(source,/if\(autoLoaded\.current[^\n]*\|\|requestedGroup\|\|requestedPost\|\|requestedComment\)return/);
  assert.match(source,/autoLoaded\.current=true;\s*void load\(undefined,null\);/);
  assert.match(source,/readExactScopedFanComment\(/);
  assert.match(source,/row\.authorId===userId\?"You":"Member"/);
  assert.doesNotMatch(source,/Official club|create_post|\.from\("profiles"\)/);
  assert.match(source,/mode="member"/);
 }
});

test("club actions stay orange without fabricating a club palette from a division",()=>{
 const hero=readFileSync(new URL("../components/TeamProfileHero.tsx",import.meta.url),"utf8");
 assert.match(hero,/const accent = "#FF5A1F"/);
 assert.match(hero,/hc-team-hero-fan-link[^\n]+background:accent,color:"#17120F"/);
 assert.doesNotMatch(hero,/background:[^\n]+gender === "womens"/);
});
