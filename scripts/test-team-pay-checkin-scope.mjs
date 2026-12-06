import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const src=readFileSync(new URL("../app/api/team-pay-checkins/route.ts",import.meta.url),"utf8");
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const owner="11111111-1111-4111-8111-111111111111",team="22222222-2222-4222-8222-222222222222";
const now=new Date(),month=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1)).toISOString().slice(0,10);
function fixture(opts={}){
 let checks=0,proofs=0,writes=0;
 const scoped={auth:{async getUser(token){assert.equal(token,"fixture");return {data:{user:{id:owner,email_confirmed_at:"2026-01-01"}},error:null};}},async rpc(name,args){assert.equal(name,"can_user_review_team");assert.deepEqual(args,{p_user_id:owner,p_team_id:team});proofs++;return {data:opts.eligible??true,error:null};}};
 const db={from(table){if(table==="team_pay_checkins")return {async insert(row){writes++;assert.deepEqual(row,{team_id:team,player_id:owner,pay_month:month,pay_status:"late"});return {error:opts.duplicate?{code:"23505"}:null};}};const q={select(){return q;},eq(k,v){assert.equal(v,owner);return q;},async maybeSingle(){return {data:table==="profiles"?{account_type:"player",player_verified:true}:{plan:"pro",status:"active"},error:null};}};return q;}};
 class RequestBodyError extends Error{constructor(status){super();this.status=status;}}
 const modules={"next/server":{NextResponse:{json:(body,opts={})=>({body,status:opts.status??200})}},"@supabase/supabase-js":{createClient(_url,key,options){if(key==="service")return db;assert.equal(options.global.headers.Authorization,"Bearer fixture");return scoped;}},"../../../lib/membership-tier":{getHoopCheckEntitlements:()=>({canSubmitPayCheckIn:!opts.denied})},"../../../lib/native2/media-session":{async native2MediaSessionAllowed(client,token,user){assert.equal(client,scoped);assert.equal(token,"fixture");assert.equal(user.id,owner);return (opts.sessions??[true,true])[checks++]===true;}},"../../../lib/server/read-json-body":{RequestBodyError,readJsonBody:async()=>opts.body??{teamId:team,month,status:"late"}}};
 const exports={};new Function("require","exports","process",js)(name=>{assert.ok(modules[name],name);return modules[name];},exports,{env:{NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"service"}});
 return {post:()=>exports.POST({headers:{get:()=>opts.header??"Bearer fixture"}}),counts:()=>({checks,proofs,writes})};
}
for(const [name,opts,status,counts] of [
 ["verified player uses caller eligibility before service-only insert",{},201,{checks:2,proofs:1,writes:1}],
 ["ineligible affiliation",{eligible:false},403,{checks:1,proofs:1,writes:0}],
 ["revoked session",{sessions:[false]},403,{checks:1,proofs:0,writes:0}],
 ["revoked after eligibility",{sessions:[true,false]},403,{checks:2,proofs:1,writes:0}],
 ["membership denied",{denied:true},403,{checks:1,proofs:0,writes:0}],
 ["duplicate month",{duplicate:true},409,{checks:2,proofs:1,writes:1}],
 ["malformed bearer",{header:"fixture"},401,{checks:0,proofs:0,writes:0}],
 ["foreign owner argument",{body:{teamId:team,month,status:"late",ownerId:owner}},400,{checks:0,proofs:0,writes:0}]
])test(name,async()=>{const f=fixture(opts);assert.equal((await f.post()).status,status);assert.deepEqual(f.counts(),counts);});
