import assert from "node:assert/strict";
import {test} from "node:test";
import {isOfficialHoopCheckAuthor,officialHoopCheckIdentity} from "../../../lib/hoopfeed/official-identity.ts";
import {helpAnswers,matchingHelpAnswers,localizedHelp,localizedHelpMatches} from "../../../lib/mobile-copy/hoopcheck-help.ts";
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

test("all 19 locales have seven accessible help topics and localized query results",()=>{
 for(const language of ["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"]){
  const help=localizedHelp(language);
  assert.equal(help.locale,language);
  assert.equal(help.articles.length,7);
  assert.ok(help.heading&&help.ask&&help.noMatch&&help.official);
  for(const article of help.articles){
   assert.ok(article.question&&article.answer);
   if(language!=="en")assert.equal(localizedHelpMatches(article.question,language)[0]?.id,article.id);
  }
  assert.deepEqual(localizedHelpMatches("",language),[]);
 }
});

test("official brand presentation requires the exact confirmed account id, never the handle or display name",()=>{
 assert.equal(isOfficialHoopCheckAuthor(officialHoopCheckIdentity.publicProfileId),true);
 for(const value of [null,undefined,"hoopcheck","@hoopcheck","Hoop Check","HoopCheck™","00000000-0000-4000-8000-000000000000", {id:officialHoopCheckIdentity.publicProfileId}]) assert.equal(isOfficialHoopCheckAuthor(value),false);
});
