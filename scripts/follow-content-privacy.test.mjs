import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const source=ts.transpileModule(read("lib/server/follow-content-privacy.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const helper=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222",c="33333333-3333-4333-8333-333333333333";
test("actual service-only calls are exact and reject null/malformed/missing receipts",async()=>{
 for(const result of [{data:true},{data:"true"},{data:null},{error:{code:"PGRST202"}},{data:false}]){
  const calls=[];
  const service={rpc:async(name,args)=>{calls.push([name,args]);return result;}};
  assert.equal(await helper.privacyMediaIssueAllowed(service,a,true),result.data===true);
  assert.equal(await helper.publicShareOwnerAllowed(service,a),result.data===true);
  assert.deepEqual(calls,[["hoopcheck_media_issue_allowed",{p_owner:a,p_legacy:true}],["hoopcheck_follow_owner_is_public",{p_owner:a}]]);
 }
 assert.equal(await helper.privacyMediaIssueAllowed({rpc:async()=>{throw Error("unavailable")}},a,false),false);
});
test("review receipt may filter exact known IDs only; unknown or duplicate denial never becomes empty success",async()=>{
 for(const [result,expected] of [[{data:[a]},[a]],[{data:[]},[]],[{data:[c]},null],[{data:[a,a]},null],[{data:null},null],[{error:{code:"PGRST202"}},null]]){
  const calls=[];const service={rpc:async(name,args)=>{calls.push([name,args]);return result;}};
  const receipt=await helper.reviewPrivacyAllowedIds(service,c,"reviews",[a,b]);
  assert.deepEqual(receipt===null?null:[...receipt],expected);
  assert.deepEqual(calls,[["hoopcheck_review_privacy_allowed_ids",{p_viewer:c,p_kind:"reviews",p_ids:[a,b]}]]);
 }
 assert.equal(await helper.reviewPrivacyAllowedIds({rpc:()=>assert.fail("malformed")},c,"reviews",["not-an-id"]),null);
});
test("all signer routes validate caller media before service privacy checks and recheck before serializing",()=>{
 const feed=read("app/api/hoopfeed/media/route.ts");
 assert.ok(feed.indexOf("if (!attachedKind")<feed.indexOf("snapshots.set"));
 assert.match(feed,/privacyMediaIssueAllowed\(admin, prior.owner, legacy\)/);
 assert.match(feed,/if \(!await issueStillAllowed\(legacyFeedCarrier\(media.bucket\)\)\)[\s\S]*?createSignedUrl\(media.path, ttl\)[\s\S]*?if \(!await issueStillAllowed\(legacyFeedCarrier\(media.bucket\)\)/);
 for(const p of ["fan-feed","team-fanfeed"]){
  const route=read("app/api/"+p+"/media/route.ts");
  assert.ok(route.indexOf("if (!media)")<route.indexOf("privacyMediaIssueAllowed(admin, post.author_id"));
  assert.match(route,/if \(!await gate\(\) \|\| !await unchanged\(\)\)[\s\S]*?createSignedUrl[\s\S]*?if \(!await gate\(\) \|\| !await unchanged\(\)/);
 }
 const reel=read("app/api/hoopreels/catalog/route.ts");
 assert.ok(reel.indexOf("const before = ids.length ? await readVisiblePosts()")<reel.indexOf("privacyMediaIssueAllowed(manifestClient"));
 assert.ok(reel.indexOf("const allowed = await readIssuablePosts()")<reel.indexOf("const catalog = await muxPilotCatalog"));
 assert.match(reel,/const latest = \(await readIssuablePosts\(\)\)\.filter/);
 const passport=read("app/api/passport-share/public/[token]/route.ts");
 assert.ok(passport.indexOf("tokenIsLive(tokenResult.data, now)")<passport.indexOf("publicShareOwnerAllowed(service, playerId)"));
 assert.equal((passport.match(/publicShareOwnerAllowed\(service, playerId\)/g)||[]).length,2);
 assert.match(passport,/finalToken.error \|\| !finalToken.data/);
});
