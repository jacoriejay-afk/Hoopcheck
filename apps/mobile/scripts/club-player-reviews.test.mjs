import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { verifiedClubReviewLinks } from "../src/native/careerClaims.ts";
import { confirmedReviewSubmission } from "../src/native/verifiedReviewSeasons.ts";
import { readReviewAccess } from "../src/native/reviewAccess.ts";

const clubId="5d1752f3-6314-46e8-b0bd-c2c0b06a7f07";
const secondId="1a2d8a9f-8e7a-4d91-a384-13bf4ebd16b2";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("Career history links each verified club once and keeps men and women distinct",()=>{
 const claim={verification_status:"verified",team_id:clubId,womens_team_id:null,historicalClub:{name:"Club A"}};
 assert.deepEqual(verifiedClubReviewLinks([
  claim,claim,{...claim,team_id:null,womens_team_id:clubId,historicalClub:{name:"Club A Women"}},
  {...claim,team_id:secondId,verification_status:"pending"},{...claim,team_id:secondId,verification_status:"revoked"},
  {...claim,team_id:secondId,womens_team_id:clubId},{...claim,team_id:"missing-slug"},{...claim,team_id:secondId,historicalClub:null},
 ]),[{id:clubId,name:"Club A",directory:"men"},{id:clubId,name:"Club A Women",directory:"women"}]);
 const career=read("../app/account/career-history.tsx");
 assert.match(career,/club\.directory==="women"\?"\/womens\/\[id\]":"\/teams\/\[id\]",params:\{id:club\.id,tab:"reviews"\}/);
});

test("The team CTA uses authenticated, exact-club permissions without returning restricted review text",async()=>{
 const result=await readReviewAccess("https://hoopcheck.example","private.bearer",clubId,undefined,async(url,init)=>{
  assert.equal(new URL(url).searchParams.get("entityType"),"team");
  assert.equal(new URL(url).searchParams.get("entityId"),clubId);
  assert.equal(init.cache,"no-store");
  assert.equal(init.headers.Authorization,"Bearer private.bearer");
  return new Response(JSON.stringify({canReadFull:false,canWrite:false,reviews:[{id:secondId,created_at:"2026-03-21",title:"Hidden",body:"Hidden",overall_rating:5}]}));
 },"team");
 assert.deepEqual(result,{canReadFull:false,canWrite:false,reviews:[]});
 const team=read("../app/teams/[id].tsx");
 assert.match(team,/currentReceipt && currentReceipt\.canWrite \?/);
 assert.match(team,/after\.data\.session\.access_token!==token/);
});

test("Only a valid committed pending receipt can show successful submission",()=>{
 assert.ok(confirmedReviewSubmission(201,{id:clubId,status:"pending"}));
 assert.ok(confirmedReviewSubmission(201,{id:clubId,status:"pending",created_at:"2026-03-21"}));
 for(const [status,value] of [[200,{id:clubId,status:"pending"}],[201,null],[201,{}],[201,{id:"none",status:"pending"}],[201,{id:clubId,status:"approved"}],[409,{id:clubId,status:"pending"}]])assert.equal(confirmedReviewSubmission(status,value),false);
 const form=read("../app/teams/[id]/review.tsx");
 assert.ok(form.indexOf("submitLock.current=true")<form.indexOf("await requireOnline()"));
 assert.ok(form.indexOf("!confirmedReviewSubmission")<form.indexOf('haptic("reviewSubmitted")'));
});
