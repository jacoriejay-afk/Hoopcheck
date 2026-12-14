import test from "node:test";import assert from "node:assert/strict";
import {screenFeedTrust,feedTrustWarnings} from "../../../lib/hoopfeed/trust-screening.ts";
test("direct credential solicitation is distinguished from ordinary safety discussion",()=>{
 for(const text of ["Send me your password","Please provide your verification code","DM your recovery phrase"])assert.equal(screenFeedTrust(text).blockCredentialRequest,true);
 for(const text of ["Never send me your password","A scammer said: send me your password","Report anyone who asks for a code","Great game tonight"])assert.equal(screenFeedTrust(text).blockCredentialRequest,false);
});
test("recruitment payment and claimed authority are warnings, not fraud findings",()=>{
 const result=screenFeedTrust("I am an official agent. Tryouts require a registration fee. Contact me on WhatsApp.");
 assert.equal(result.recruitmentPayment,true);assert.equal(result.authorityClaim,true);assert.equal(result.offPlatformRecruitment,true);assert.equal(result.blockCredentialRequest,false);
 assert.equal(feedTrustWarnings(result).length,3);
 assert.deepEqual(feedTrustWarnings(screenFeedTrust("Team practice tomorrow at 8. Great win!")),[]);
 assert.equal(screenFeedTrust("Free tryouts for next season").recruitmentPayment,false);
});
