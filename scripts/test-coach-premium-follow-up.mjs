import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placementFollowUpCalendar, placementMilestoneDate } from "../lib/coach-placement/follow-up.ts";
const now=new Date(2026,11,16,12);
const id="12345678-1234-1234-1234-123456789abc";

test("exports a generic private all-day event across a month and year boundary",()=>{
 const file=placementFollowUpCalendar("2026-12-31",id,now);
 assert.match(file,/DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
 assert.match(file,/CLASS:PRIVATE/);
 assert.doesNotMatch(file,/ATTENDEE|ORGANIZER|VALARM|DESCRIPTION|LOCATION/);
});

test("rejects invalid dates, past dates, and injected calendar fields",()=>{
 for(const date of ["2026-11-31","2026-12-15","2028-01-01","2026-12-16\r\nSUMMARY:team","12/20/2026"])assert.throws(()=>placementFollowUpCalendar(date,id,now));
 assert.throws(()=>placementFollowUpCalendar("2026-12-17","invalid",now));
 assert.equal(placementMilestoneDate(null),null);
 assert.equal(placementMilestoneDate("pending"),null);
 assert.ok(placementMilestoneDate("2026-12-18T12:00:00Z","ar"));
});

test("Premium tracker is opt-in on both surfaces without changing Pro application rights",()=>{
 const web=readFileSync(new URL("../app/coach-placement/page.tsx",import.meta.url),"utf8");
 const native=readFileSync(new URL("../apps/mobile/app/account/coach-placement.tsx",import.meta.url),"utf8");
 assert.match(web,/NEXT_PUBLIC_HOOPCHECK_PREMIUM_COACH_TRACKER==="true"/);
 assert.match(web,/premiumOwner===userId/);
 assert.match(web,/\.canStartCoachIdentityVerification/);
 assert.match(native,/EXPO_PUBLIC_HOOPCHECK_PREMIUM_COACH_TRACKER==="true"/);
 assert.match(native,/account\.tier==="pro"\|\|account\.tier==="premium"/);
 assert.match(native,/requestNativeAccount\(/);
 for(const src of [web,native])assert.match(src,/\.eq\("user_id",/);
});
