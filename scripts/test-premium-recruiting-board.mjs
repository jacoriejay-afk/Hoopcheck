import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {recruitingBoard,recruitingBoardCopy,formatBoardCounts} from "../lib/player-market/recruiting-board.ts";
const team={team_id:"authorized",team_name:"Team",country:null};
const job=(id,team_id,status,deadline)=>({id,team_id,status,deadline,title:id});
test("board only shows already-authorized jobs and exact selected applicant counts",()=>{
 const rows=[job("b","authorized","active","2026-12-19T13:00:00Z"),job("a","authorized","active","2026-12-18T13:00:00Z"),job("past","authorized","active","2026-12-15T13:00:00Z"),job("draft","authorized","draft","2026-12-18T13:00:00Z"),job("other","unrelated","active","2026-12-17T13:00:00Z")];
 const a={id:"applicant1",opportunity_id:"a",status:"shortlisted"};
 const result=recruitingBoard([team],rows,"a",[a,a,{...a,id:"wrong",opportunity_id:"other"},{...a,id:"closed",status:"closed"}],Date.parse("2026-12-16T12:00:00Z"));
 assert.deepEqual(result.dueSoon.map(x=>x.id),["a","b"]);
 assert.equal(result.active,3);assert.equal(result.drafts,1);
 assert.deepEqual(result.stages,{submitted:0,viewed:0,shortlisted:1});
 assert.equal(recruitingBoard([],rows,"a",[a],0).selectedTitle,null);
});
test("board remains separate from existing Player Market role rules and requests",()=>{
 const web=readFileSync(new URL("../app/player-market/page.tsx",import.meta.url),"utf8");
 const native=readFileSync(new URL("../apps/mobile/app/player-market.tsx",import.meta.url),"utf8");
 assert.match(web,/NEXT_PUBLIC_HOOPCHECK_PREMIUM_RECRUITING_BOARD==="true"&&profile.data.account_type==="manager"/);
 assert.match(native,/EXPO_PUBLIC_HOOPCHECK_PREMIUM_RECRUITING_BOARD==="true".*verifiedAccount.user.accountType==="manager".*verifiedAccount.tier==="premium"/);
 assert.match(web,/marketRole\(profile.data.account_type\)/);
 assert.match(native,/readMarketAccess\(supabase/);
});

test("all supported locales preserve page scope and interpolate every count",()=>{
 for(const locale of ["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"]){
  const copy=recruitingBoardCopy(locale);
  assert.ok(copy.title&&copy.deadlines&&copy.empty);
  const opportunities=formatBoardCounts(copy.opportunities,{active:12,drafts:34},locale);
  const applicants=formatBoardCounts(copy.applicants,{submitted:12,viewed:34,shortlisted:56},locale);
  for(const value of [12,34])assert.ok(opportunities.includes(new Intl.NumberFormat(locale).format(value)));
  for(const value of [12,34,56])assert.ok(applicants.includes(new Intl.NumberFormat(locale).format(value)));
  assert.doesNotMatch(opportunities+applicants,/\{\w+\}/);
 }
});
