import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(path)=>readFileSync(new URL(path,import.meta.url),"utf8");
test("attendance hub distinguishes all three modes on web and native",()=>{
 for(const source of [read("../../../app/arena-checkin/page.tsx"),read("../app/account/attendance.tsx")]){
  for(const label of ["Personal Check-in","Self Check-in","Verified Check-in","Unlisted game · Private · Unverified","Listed game · Private · Unverified","Authorized venue · Evidence required","Listed-game attendance privacy"])assert.ok(source.includes(label),label);
  assert.match(source,/Only approved venue evidence can produce verified attendance/);
 }
});
test("native attendance hub retains independent privacy access and guarded game access",()=>{
 const source=read("../app/account/attendance.tsx");
 assert.match(source,/nativeArenaSelfEnabled&&eligible/);
 assert.match(source,/NATIVE2_ENABLED\.arenaCheckIn&&eligible/);
 assert.match(source,/privacyEnabled\?<Button secondary onPress=\{\(\)=>router\.push\("\/account\/attendance-privacy"\)\}/);
 assert.match(source,/historyOnly/);
 const role=read("../components/RoleHub.tsx");
 assert.ok(role.includes("EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_PRIVACY_ENABLED"));
});
