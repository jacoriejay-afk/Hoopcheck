import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {clubOverviewMax,overviewClubIds,overviewCount,parseClubOverview,clubOverviewText,clubOverviewSessionAction} from "../lib/team-hq/premium-club-overview.ts";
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
 assert.equal(parseClubOverview({ownerId:"a",clubs:[club,{...club,id:id.toUpperCase()}]},"a"),null);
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

test("all supported languages have Club Admin overview copy and locale variants fall back correctly",()=>{
 const locales=["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"];
 const keys=["title","description","unavailable","checking","timeout","changed","invalid","refresh","members","posts","joins","reports","missing","empty","retry","premium"];
 for(const locale of locales)for(const key of keys)assert.ok(clubOverviewText(locale,key).trim());
 assert.equal(clubOverviewText("es-MX","title"),clubOverviewText("es","title"));
 assert.equal(clubOverviewText("xx","title"),clubOverviewText("en","title"));
});

test("token rotation invalidates old counts and reloads only the same owner",()=>{
 assert.equal(clubOverviewSessionAction("INITIAL_SESSION",null,"a"),"keep");
 for(const event of ["TOKEN_REFRESHED","USER_UPDATED","SIGNED_IN","MFA_CHALLENGE_VERIFIED"]){
  assert.equal(clubOverviewSessionAction(event,"a","a"),"reload");
  assert.equal(clubOverviewSessionAction(event,"b","a"),"clear");
  assert.equal(clubOverviewSessionAction(event,null,"a"),"clear");
 }
 assert.equal(clubOverviewSessionAction("SIGNED_OUT","a","a"),"clear");
 for(const name of ["../components/PremiumClubOverview.tsx","../apps/mobile/app/account/club-admin-overview.tsx"]){
  const source=readFileSync(new URL(name,import.meta.url),"utf8");
  assert.match(source,/clubOverviewSessionAction\(event,session\?\.user\.id\?\?null,owner\)/);
  assert.match(source,/if\(action==="reload"\)set(?:Retry|Revision)/);
 }
});
