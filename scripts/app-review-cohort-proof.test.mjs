import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createAppleReviewContext, REVIEW_SUPABASE_ORIGIN } from "../lib/auth/apple-review-context.ts";
import { issueVerifiedReviewCohort, verifyReviewCohort } from "../lib/server/apple/review-cohort-proof.ts";
const now=1760000000000;
const owner="11111111-1111-4111-8111-111111111111";
const other="22222222-2222-4222-8222-222222222222";
const session=Object.freeze({owner,session:"33333333-3333-4333-8333-333333333333",expiresAt:now+600000});
const context=createAppleReviewContext({enabled:true,database:REVIEW_SUPABASE_ORIGIN,api:"https://review.example.com",approvedApi:"https://review.example.com"});
const cohort={context,owner,key:Buffer.alloc(32,7),generation:"fixture-generation-001",expiresAt:now+900000};
test("signed cohort expires within five minutes and never outlives either enrollment or Auth",()=>{
  const proof=issueVerifiedReviewCohort(cohort,session,now);
  assert.deepEqual(verifyReviewCohort(cohort,session,proof,now),{owner,session:session.session,expiresAt:now+300000});
  assert.throws(()=>verifyReviewCohort(cohort,session,proof,now+300000));
  const short={...session,expiresAt:now+1000};
  assert.equal(verifyReviewCohort(cohort,short,issueVerifiedReviewCohort(cohort,short,now),now).expiresAt,now+1000);
});
test("tampered or cross-owner/session/origin/generation/key proofs fail closed",()=>{
  const proof=issueVerifiedReviewCohort(cohort,session,now);
  for(const changed of [{...cohort,owner:other},{...cohort,generation:"fixture-generation-002"},{...cohort,key:Buffer.alloc(32,8)},{...cohort,expiresAt:now},{...cohort,context:{...context,api:"https://foreign.example.com"}}])
    assert.throws(()=>verifyReviewCohort(changed,session,proof,now));
  assert.throws(()=>verifyReviewCohort(cohort,{...session,session:other},proof,now));
  assert.throws(()=>verifyReviewCohort(cohort,{...session,expiresAt:now},proof,now));
  assert.throws(()=>verifyReviewCohort(cohort,session,proof.slice(0,-3)+"abc",now));
  for(const input of [null,"",proof+".extra","x".repeat(2049)]) assert.throws(()=>verifyReviewCohort(cohort,session,input,now));
});
test("even server-signed malformed claims and overlong TTL cannot authorize",()=>{
  const proof=issueVerifiedReviewCohort(cohort,session,now);
  const fields=JSON.parse(Buffer.from(proof.split(".")[0],"base64url").toString());
  for(const changed of [[...fields.slice(0,6),now+300001],[...fields.slice(0,6),now],["2",...fields.slice(1)], [...fields,"extra"]]){
    const b=Buffer.from(JSON.stringify(changed)).toString("base64url");
    const mac=createHmac("sha256",cohort.key).update("hoopcheck/apple-review/cohort/v1\0").update(b).digest("base64url");
    assert.throws(()=>verifyReviewCohort(cohort,session,b+"."+mac,now));
  }
});
