import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {NextResponse} from "next/server.js";
import ts from "typescript";

const read = path => readFileSync(new URL("../"+path, import.meta.url),"utf8");
const transpile = path => ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const compile = (path, imports={}) => {
  const out={};
  new Function("require","exports",transpile(path))(key=>{ assert.ok(key in imports,key); return imports[key]; },out);
  return out;
};
const helper = compile("lib/career/team-review-eligibility.ts");
const {getHoopCheckEntitlements}=compile("lib/membership-tier.ts");
const owner = "11111111-1111-4111-8111-111111111111";
const team = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";

test("review access GET returns a caller-private reason for the exact eligible or ineligible team", async()=>{
  Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"service"});
  for(const fixture of [
    {expected:"eligible", checks:1},
    {eligible:false, expected:"team-affiliation", checks:1},
    {plan:"free", staff:true, expected:"membership"},
    {verified:false, expected:"player-verification"},
    {role:"fan"}, {guest:true},
    {type:"womens-team", category:"womens", selected:other, expected:"team-affiliation"},
    {type:"womens-team", category:"womens", selected:team, expected:"eligible"},
    {type:"womens-team", expected:"womens-player-required"},
    {type:"womens-team", category:"womens", exact:true, seasons:["2024-2025"], expected:"eligible", checks:1},
    {type:"womens-team", category:"womens", exact:true, seasons:[], expected:"verified-season", checks:1},
    {rpcError:true, checks:1, status:500},
    {inactive:true, status:403},
  ]){
    let checks=0;
    const profile = {account_type:fixture.role??"player",player_verified:fixture.verified!==false,basketball_type:fixture.category,selected_womens_team_id:fixture.selected};
    const scoped={
      auth:{getUser:async()=>({data:{user:{id:owner,email_confirmed_at:"2026-01-01"}}})},
      from:table=>{const value = table==="profiles"?profile:{plan:fixture.plan??"pro",status:"active"}; const q={select:()=>q,eq:(key,id)=>{assert.equal(id,owner);return q;},maybeSingle:async()=>({data:value})};return q;},
      rpc:async(name,args)=>{
        if(name==="confirm_active_account_session")return {data:!fixture.inactive};
        if(name==="is_current_user_admin_or_moderator")return {data:!!fixture.staff};
        checks++;assert.equal(name,"can_user_review_team");assert.deepEqual(args,{p_user_id:owner,p_team_id:team});
        return {data:fixture.eligible!==false,error:fixture.rpcError?{code:"fixture"}:null};
      },
    };
    const admin={from:()=>{const q={select:()=>q,eq:()=>q,order:async()=>({data:[]})};return q;}};
    const {GET}=compile("app/api/review-access/route.ts",{
      "next/server":{NextResponse},"@supabase/supabase-js":{createClient:(_,key)=>key==="service"?admin:scoped},
      "../../../lib/review-summary":{calculateReviewSummary:()=>({})},
      "../../../lib/membership-tier":{getHoopCheckEntitlements},
      "../../../lib/career/verified-review-season":{exactSeasonReviewsEnabled:()=>!!fixture.exact,listVerifiedReviewSeasons:async(db,who,which,source)=>{checks++;assert.equal(db,scoped);assert.equal(who,owner);assert.equal(which,team);assert.equal(source,"womens_teams");return fixture.seasons;}},
      "../../../lib/season-derivation":{resolveTeamSeasonFromMemberships:async()=>null},
      "../../../lib/auth/mfa-core":{assuranceForVerifiedUser:()=>({required:false})},
      "../../../lib/server/follow-content-privacy":compile("lib/server/follow-content-privacy.ts"),
    });
    const r=await GET(new Request("https://fixture.invalid/api/review-access?entityType="+(fixture.type??"team")+"&entityId="+team,{headers:fixture.guest?{}:{Authorization:"Bearer fixture"}}));
    const body=await r.json();
    assert.equal(r.status,fixture.status??200,JSON.stringify(fixture));
    assert.equal(r.headers.get("Cache-Control"),"private, no-store");
    assert.equal(body.teamReviewEligibility,fixture.expected,JSON.stringify(fixture));
    assert.equal(checks,fixture.checks??0);
    if(r.ok)assert.equal(body.canWrite,fixture.expected==="eligible");
    assert.ok(!JSON.stringify(body).includes(owner));assert.ok(!JSON.stringify(body).includes(other));
  }
});

test("only known blockers have an appropriate next step and all four team panels use confirmed receipts",()=>{
  assert.equal(helper.readTeamReviewEligibility("staff"),null);
  assert.equal(helper.teamReviewEligibilityStep("membership"),"membership");
  for(const reason of ["player-verification","team-affiliation","verified-season"])assert.equal(helper.teamReviewEligibilityStep(reason),"verification");
  for(const reason of ["eligible","womens-player-required",undefined])assert.equal(helper.teamReviewEligibilityStep(reason),null);
  for(const path of ["app/teams/[id]/page.tsx","app/womens/[id]/page.tsx","apps/mobile/app/teams/[id].tsx","apps/mobile/app/womens/[id].tsx"]){
    const text=read(path);
    assert.match(text,/teamReviewEligibilityMessage/);assert.match(text,/teamReviewEligibilityStep/);
    assert.match(text,/accountType === "player"|account_type === "player"/);
  }
});
