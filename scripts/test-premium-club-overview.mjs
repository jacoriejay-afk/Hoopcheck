import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {clubOverviewMax,overviewClubIds,overviewCount,parseClubOverview} from "../lib/team-hq/premium-club-overview.ts";
const id="12345678-1234-1234-1234-123456789abc";
const club={id,name:"Approved club",fanMembers:12,publishedWeek:1,pendingJoins:null,openReports:null};
test("verified ID set is capped, normalized, deduplicated and fail-closed",()=>{
 assert.deepEqual(overviewClubIds([{entity_id:id},{entity_id:id.toUpperCase()}]),[id]);
 assert.equal(overviewClubIds([{entity_id:"other"}]),null);
 assert.equal(overviewClubIds(Array.from({length:clubOverviewMax+1},()=>({entity_id:id}))),null);
});
test("count-only receipt is bound to the owner and distinguishes unavailable from zero",()=>{
 assert.equal(overviewCount(null),null);assert.equal(overviewCount("0"),0);assert.equal(overviewCount(-1),null);
 assert.deepEqual(parseClubOverview({ownerId:"a",clubs:[club]},"a"),[club]);
 assert.equal(parseClubOverview({ownerId:"a",clubs:[club]},"b"),null);
 assert.equal(parseClubOverview({ownerId:"a",clubs:[{...club,memberNames:["not exported"]}]},"a"),null);
 assert.equal(parseClubOverview({ownerId:"a",clubs:[club,club]},"a"),null);
});
test("club scope is from approved own claims, with no Player Market or staff access escalation",()=>{
 const route=readFileSync(new URL("../app/api/team-hq/premium-club-overview/route.ts",import.meta.url),"utf8");
 const native=readFileSync(new URL("../apps/mobile/app/account/club-admin-overview.tsx",import.meta.url),"utf8");
 assert.match(route,/HOOPCHECK_PREMIUM_CLUB_OVERVIEW!=="true"/);
 assert.match(route,/viewer.accountType!=="club_admin"/);
 assert.match(route,/getActiveMembershipTier\(m.data\)!=="premium"/);
 assert.match(route,/\.eq\("requester_id",viewer.id\).*\.eq\("team_directory","men"\).*\.eq\("status","approved"\)/);
 assert.match(route,/current\.ids\.join\(","\)!==first\.ids\.join/);
 assert.match(route,/head:true,count:"exact"/);
 assert.doesNotMatch(route,/SUPABASE_SERVICE_ROLE_KEY|player.market|member_names|reviewer_note/i);
 assert.match(native,/account\?\.user.accountType==="club_admin".*account\.tier==="premium"/);
});
