import test from "node:test";
import assert from "node:assert/strict";
import {permitFor,preflightSql,seedSql,verifySql,cleanupSql} from "./runner.mjs";
const p={run_id:"123456",sha:"a".repeat(40),fixture_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
 owner_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",request_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
 operator_id:"dddddddd-dddd-4ddd-8ddd-dddddddddddd",expires_utc:"2027-01-01T00:10:00Z"};
const env={GITHUB_REPOSITORY:"jacoriejay-afk/Hoopcheck",GITHUB_REF:"refs/heads/main",
 GITHUB_REF_PROTECTED:"true",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",
 GITHUB_ACTOR:"jacoriejay-afk",GITHUB_TRIGGERING_ACTOR:"jacoriejay-afk",RUNNER_ENVIRONMENT:"github-hosted",
 HC_TEST_ORDINARY_QUEUE_ENABLED:"true",GITHUB_RUN_ID:p.run_id,GITHUB_SHA:p.sha,
 HC_TEST_ORDINARY_QUEUE_PERMIT:JSON.stringify(p)};
test("only an exact fresh protected run permit is accepted",()=>{
 const now=Date.parse("2027-01-01T00:05:00Z");
 assert.deepEqual(permitFor(env,now),p);
 for(const change of [{GITHUB_RUN_ATTEMPT:"2"},{GITHUB_SHA:"b".repeat(40)},
  {GITHUB_REF:"refs/heads/other"},{HC_TEST_ORDINARY_QUEUE_ENABLED:"false"},
  {GITHUB_ACTOR:"someone-else"},{HC_TEST_ORDINARY_QUEUE_PERMIT:JSON.stringify({...p,owner_id:p.operator_id})},
  {HC_TEST_ORDINARY_QUEUE_PERMIT:JSON.stringify({...p,request_id:"'; DELETE FROM x;--"})}])
  assert.throws(()=>permitFor({...env,...change},now));
 assert.throws(()=>permitFor(env,Date.parse("2027-01-01T00:10:00Z")));
});
test("SQL keeps gates off and cleanup is limited to an unclaimed tagged specimen",()=>{
 for(const sql of [preflightSql(p),seedSql(p),verifySql(p),cleanupSql(p)]) {
  assert.match(sql,/7720368535670470033/);
  assert.match(sql,/NOT worker_enabled/);
  assert.match(sql,/NOT request_enabled/);
  assert.match(sql,/completion_retirement_production_inventory_matches/);
  assert.doesNotMatch(sql,/SET\s+(worker_enabled|request_enabled)\s*=\s*true/i);
 }
 assert.match(seedSql(p),/zero_financial_subject_clear/);
 assert.match(verifySql(p),/ordinary_zero_financial/);
 assert.match(cleanupSql(p),/Unexpected cleanup reference shape/);
 assert.match(cleanupSql(p),/next_step<>1/);
 assert.match(cleanupSql(p),/Synthetic request has retained evidence/);
 assert.match(cleanupSql(p),/DELETE FROM public.account_deletion_requests WHERE id=/);
 assert.doesNotMatch(cleanupSql(p),/DELETE FROM auth|DELETE FROM public\.profiles/);
});

test("signed SQL binds the exact permit without a standing admin",()=>{
 const signed={...p,session_id:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",browser_origin:"https://isolated-review-test.vercel.app"};
 for(const sql of [preflightSql(signed),seedSql(signed),verifySql(signed),cleanupSql(signed)]) {
  assert.match(sql,/signed_queue_qualification_permit/);
  assert.match(sql,/claimed_session_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'/);
  assert.match(sql,/NOT EXISTS\(SELECT FROM public.admin_roles WHERE user_id=/);
 }
 assert.match(verifySql(signed),/approval_succeeded_at IS NOT NULL/);
 assert.throws(()=>seedSql({...signed,browser_origin:"https://bad.example/';--"}));
});
