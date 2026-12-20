import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {runHoopGroupsTextModeration} from "../lib/server/hoopgroups-auto-moderation.mjs";
const fixtureKey=(ref,role="service_role")=>"e30."+Buffer.from(JSON.stringify({role,ref})).toString("base64url")+".fixture";
const env={HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF:"oibsppyngtbfaitlxlvl",HOOPGROUPS_ISOLATED_AUTO_MODERATION_ENABLED:"true",HOOPGROUPS_AUTO_MODERATION_EXPECTED_PROJECT_REF:"oibsppyngtbfaitlxlvl",SUPABASE_URL:"https://oibsppyngtbfaitlxlvl.supabase.co",SUPABASE_SERVICE_ROLE_KEY:fixtureKey("oibsppyngtbfaitlxlvl"),OPENAI_API_KEY:"test-provider-token"};
const id=(n)=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
const claim=(n,body="Box out before you rebound.")=>({post_id:id(n),lease_id:id(n+10),body,content_digest:createHash("sha256").update(body).digest("hex")});
function fixture(rows,providerReply,decision="approved"){
 const calls=[];
 const fetch=async(url,init)=>{
  const body=JSON.parse(init.body);calls.push({url,body,auth:init.headers.Authorization});
  assert.equal(init.redirect,"error");assert.ok(init.signal);
  if(url.endsWith("/claim_hoop_group_text_scan"))return Response.json(rows);
  if(url.endsWith("/decide_hoop_group_text_scan"))return Response.json(decision);
  assert.equal(url,"https://api.openai.com/v1/moderations");
  if(providerReply instanceof Error)throw providerReply;
  return providerReply??Response.json({model:"omni-moderation-latest",results:[{flagged:false}]});
 };
 return {fetch,calls};
}
test("disabled and wrong projects cannot claim or call a moderation provider",async()=>{
 const f=fixture([]);
 assert.equal((await runHoopGroupsTextModeration({},f.fetch)).state,"disabled");
 await assert.rejects(runHoopGroupsTextModeration({...env,SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co"},f.fetch),/bindings/);
 for (const changes of [{HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF:""}, {SUPABASE_SERVICE_ROLE_KEY:fixtureKey("vcprqpjkyubzzcjatdpx")}, {SUPABASE_SERVICE_ROLE_KEY:fixtureKey("ucbdceaieyenljcwlhnj")}, {SUPABASE_SERVICE_ROLE_KEY:fixtureKey("oibsppyngtbfaitlxlvl","authenticated")}, {SUPABASE_URL:"https://vcprqpjkyubzzcjatdpx.supabase.co"}]) await assert.rejects(runHoopGroupsTextModeration({...env,...changes},f.fetch),/bindings/);
 assert.equal(f.calls.length,0);
});
test("clean response submits only the exact lease and digest; provider sees text, no identifiers",async()=>{
 const row=claim(1),f=fixture([row]);
 assert.deepEqual(await runHoopGroupsTextModeration(env,f.fetch),{state:"checked",claimed:1,approved:1,flagged:0,stale:0,held:0});
 assert.deepEqual(f.calls[0].body,{p_limit:5});
 assert.deepEqual(f.calls[1].body,{model:"omni-moderation-latest",input:row.body});
 assert.equal(f.calls[1].auth,"Bearer test-provider-token");
 assert.equal(f.calls[2].auth,"Bearer "+env.SUPABASE_SERVICE_ROLE_KEY);
 assert.deepEqual(f.calls[2].body,{p_post_id:row.post_id,p_lease_id:row.lease_id,p_content_digest:row.content_digest,p_decision:"approved",p_model:"omni-moderation-latest"});
});
test("flagged or stale response never counts as publication",async()=>{
 const f=fixture([claim(1)],Response.json({model:"omni-moderation-2024-09-26",results:[{flagged:true}]}),"flagged");
 assert.equal((await runHoopGroupsTextModeration(env,f.fetch)).flagged,1);assert.equal(f.calls[2].body.p_decision,"flagged");
 const g=fixture([claim(1)],undefined,"stale");assert.equal((await runHoopGroupsTextModeration(env,g.fetch)).stale,1);
});
test("timeouts, unclear and malformed provider results never write decisions",async()=>{
 for(const invalid of [Error("fixture timeout"),new Response("",{status:429}),Response.json({model:"omni-moderation-latest",results:[]}),Response.json({model:"unexpected",results:[{flagged:false}]})]){
  const f=fixture([claim(1)],invalid);
  assert.equal((await runHoopGroupsTextModeration(env,f.fetch)).held,1);
  assert.equal(f.calls.length,2);
 }
});
test("mismatched or duplicate claim, links and over-budget batches cannot leave the database boundary",async()=>{
 for(const rows of [[{...claim(1),content_digest:"0".repeat(64)}],[claim(1),claim(1)],Array.from({length:6},(_,i)=>claim(i))]){
  const f=fixture(rows);
  await assert.rejects(runHoopGroupsTextModeration(env,f.fetch),/invalid moderation claim/);
  assert.equal(f.calls.length,1);
 }
});

test("a quarantined link or apparent phone number does not stop another eligible item",async()=>{
 const f=fixture([claim(1,"watch https://example.org"),claim(2,"Call +1 555 555 5555"),claim(3)]);
 const r=await runHoopGroupsTextModeration(env,f.fetch);
 assert.equal(r.held,2);assert.equal(r.approved,1);
 assert.deepEqual(f.calls[1].body,{model:"omni-moderation-latest",input:claim(3).body});
});
