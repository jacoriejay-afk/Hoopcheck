import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const asModule=async path=>{
 const code=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 return import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
};
const {foundingMemberEligible,FOUNDER_ACCOUNT_CUTOFF_UTC}=await asModule("lib/owner/founding-member.ts");
const {readPublicFoundingMember}=await asModule("apps/mobile/src/native/foundingMember.ts");

test("the frozen Auth creation cutoff includes exactly the boundary but no later microsecond",()=>{
 const base={enabled:true,confirmed:true,cutoff:FOUNDER_ACCOUNT_CUTOFF_UTC,now:Date.parse("2026-12-18T00:00:00Z"),inclusive:true};
 assert.equal(FOUNDER_ACCOUNT_CUTOFF_UTC,"2026-12-17T07:04:32Z");
 for(const createdAt of ["2026-12-17T07:04:31.999999+00:00","2026-12-17T07:04:32.000000Z"])
  assert.equal(foundingMemberEligible({...base,createdAt}),true);
 for(const createdAt of ["2026-12-17T07:04:32.000001Z","2027-01-01T00:00:00Z","2026-11-31T00:00:00Z",null])
  assert.equal(foundingMemberEligible({...base,createdAt}),false);
 assert.equal(foundingMemberEligible({...base,createdAt:base.cutoff,confirmed:false}),false);
});

test("public Founder reads carry only the exact profile and authenticated session, and fail closed",async()=>{
 const profile="11111111-1111-4111-8111-111111111111";
 const signal=new AbortController().signal;
 const calls=[];
 const client={rpc:(name,args)=>{calls.push([name,args]);return {setHeader:(key,value)=>{calls.push([key,value]);return {abortSignal:async sent=>{assert.equal(sent,signal);return {error:null,data:true};}};}};}};
 assert.equal(await readPublicFoundingMember(client,profile,"signed-token",signal),true);
 assert.deepEqual(calls,[["get_profile_founder_badge",{p_profile_id:profile}],["Authorization","Bearer signed-token"]]);
 assert.equal(await readPublicFoundingMember(client,profile,"",signal),false);
 assert.equal(await readPublicFoundingMember(client,"malformed","signed-token",signal),false);
 const blocked=new AbortController();blocked.abort();
 assert.equal(await readPublicFoundingMember(client,profile,"signed-token",blocked.signal),false);
 assert.equal(calls.length,2);
});

test("the rollout backfills only canonical human Auth accounts and exposes only an authorized boolean",()=>{
 const sql=read("supabase/candidates/founder_badge_cohort_review_only.sql");
 assert.match(sql,/FROM auth\.users u\s+WHERE u\.created_at <= TIMESTAMPTZ '2026-12-17 07:04:32\+00'/);
 assert.match(sql,/u\.is_anonymous IS FALSE/);
 assert.match(sql,/REFERENCES auth\.users\(id\) ON DELETE CASCADE/);
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/);
 assert.match(sql,/NOT COALESCE\(public\.confirm_active_account_session\(\), false\)/);
 assert.match(sql,/frozen_accounts f WHERE f\.owner_id = p_profile_id/);
 assert.match(sql,/NOT COALESCE\(hoopcheck_security\.mfa_satisfied\(\), false\)/);
 assert.match(sql,/b\.blocker_id = p_profile_id AND b\.blocked_id = viewer/);
 assert.match(sql,/public\.get_public_player_profile\(p_profile_id\)/);
 assert.match(sql,/target_visibility IS DISTINCT FROM 'public'/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.get_profile_founder_badge\(uuid\) TO authenticated/);
 assert.match(sql,/RETURNS boolean\s+LANGUAGE sql STABLE SECURITY INVOKER/);
 assert.doesNotMatch(sql,/GRANT (?:SELECT|ALL).*TO (?:anon|authenticated)/i);
});
