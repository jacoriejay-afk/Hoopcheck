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
