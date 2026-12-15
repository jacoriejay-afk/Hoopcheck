import assert from "node:assert/strict";
import {test} from "node:test";
import {helpAnswers,matchingHelpAnswers} from "../../../lib/mobile-copy/hoopcheck-help.ts";
import {parseRememberedEmails,rememberEmail} from "../../../lib/auth/remembered-accounts.ts";
test("HoopBot ranks focused answers and refuses to invent unsupported guidance",()=>{
 assert.equal(matchingHelpAnswers("How can I restore my subscription?")[0]?.id,"billing");
 assert.equal(matchingHelpAnswers("How do I get verified?")[0]?.id,"verification");
 assert.equal(matchingHelpAnswers("Upcoming fixtures")[0]?.id,"schedule");
 assert.deepEqual(matchingHelpAnswers("what can you tell me about the weather"),[]);
 assert.deepEqual(matchingHelpAnswers(""),[]);
 assert.equal(new Set(helpAnswers.map(item=>item.id)).size,helpAnswers.length);
});
test("Account picker only accepts valid email strings and deduplicates remembered identifiers",()=>{
 assert.deepEqual(parseRememberedEmails("invalid"),[]);
 assert.deepEqual(parseRememberedEmails(JSON.stringify([{password:"secret"},"invalid","a@example.com","a@example.com"])),["a@example.com"]);
 assert.deepEqual(rememberEmail(["old@example.com"]," NEW@example.com "),["new@example.com","old@example.com"]);
 assert.equal(rememberEmail(["a@x.com","b@x.com","c@x.com","d@x.com","e@x.com"],"f@x.com").length,5);
});
