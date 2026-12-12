import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const src=readFileSync(new URL("../app/api/team-pay-checkins/route.ts",import.meta.url),"utf8");
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const owner="11111111-1111-4111-8111-111111111111",team="22222222-2222-4222-8222-222222222222";
const now=new Date(),month=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1)).toISOString().slice(0,10);
function fixture(opts={}){
 let checks=0,proofs=0,writes=0,pages=0;
 const scoped={auth:{async getUser(token){assert.equal(token,"fixture");return {data:{user:{id:owner,email_confirmed_at:"2026-01-01"}},error:null};}},async rpc(name,args){assert.equal(name,"can_user_review_team");assert.deepEqual(args,{p_user_id:owner,p_team_id:team});proofs++;return {data:opts.eligible??true,error:null};}};
 const db={from(table){if(table==="team_pay_checkins")return {
  async insert(row){writes++;assert.deepEqual(row,{team_id:team,player_id:owner,pay_month:month,pay_status:"late"});return {error:opts.duplicate?{code:"23505"}:null};},
  select(fields,options){
   assert.equal(fields,"id,team_id,pay_month,pay_status");assert.deepEqual(options,{count:"exact"});
   const q={eq(k,v){assert.equal(k,"team_id");assert.equal(v,team);return q;},gte(k,v){assert.equal(k,"pay_month");assert.ok(v<=month);return q;},lte(k,v){assert.equal(k,"pay_month");assert.equal(v,month);return q;},order(k,v){assert.equal(k,"id");assert.deepEqual(v,{ascending:true});return q;},async range(start,end){
    assert.equal(start,pages*500);assert.equal(end,start+499);pages++;
    const rows=opts.rows??[],data=rows.slice(start,end+1);
    return opts.pageResponse?opts.pageResponse({start,end,data,count:rows.length}):{data,count:rows.length,error:null};
   }};
   return q;
  }
 };const q={select(){return q;},eq(k,v){assert.equal(v,owner);return q;},async maybeSingle(){return {data:table==="profiles"?{account_type:"player",player_verified:true}:{plan:"pro",status:"active"},error:null};}};return q;}};
 class RequestBodyError extends Error{constructor(status){super();this.status=status;}}
 const modules={"next/server":{NextResponse:{json:(body,opts={})=>({body,status:opts.status??200})}},"@supabase/supabase-js":{createClient(_url,key,options){if(key==="service")return db;assert.equal(options.global.headers.Authorization,"Bearer fixture");return scoped;}},"../../../lib/membership-tier":{getHoopCheckEntitlements:()=>({canSubmitPayCheckIn:!opts.denied,canViewTeamPayHistory:!opts.denied})},"../../../lib/native2/media-session":{async native2MediaSessionAllowed(client,token,user){assert.equal(client,scoped);assert.equal(token,"fixture");assert.equal(user.id,owner);return (opts.sessions??[true,true])[checks++]===true;}},"../../../lib/server/read-json-body":{RequestBodyError,readJsonBody:async()=>opts.body??{teamId:team,month,status:"late"}}};
 const exports={};new Function("require","exports","process",js)(name=>{assert.ok(modules[name],name);return modules[name];},exports,{env:{NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"service"}});
 return {post:()=>exports.POST({headers:{get:()=>opts.header??"Bearer fixture"}}),get:(query="teamId="+team)=>exports.GET({url:"https://fixture.invalid/api/team-pay-checkins?"+query,headers:{get:()=>opts.header??"Bearer fixture"}}),counts:()=>({checks,proofs,writes}),pages:()=>pages};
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

const makeRow=(index,status="late",overrides={})=>({id:"00000000-0000-4000-8000-"+String(index).padStart(12,"0"),team_id:team,pay_month:month,pay_status:status,...overrides});
test("pay history reads complete scoped pages and returns anonymous aggregates only",async()=>{
 const rows=Array.from({length:1001},(_,i)=>makeRow(i+1,i<500?"on_time":i===1000?"missing":"late"));
 const f=fixture({rows}),r=await f.get();assert.equal(r.status,200);assert.deepEqual(r.body,{months:[{month,total:1001,on_time:500,late:500,missing:1}]});assert.equal(f.pages(),3);assert.deepEqual(f.counts(),{checks:2,proofs:0,writes:0});
});
test("pay history suppresses small samples and denies revoked or ineligible sessions",async()=>{
 const rows=[makeRow(1),makeRow(2)];
 assert.deepEqual((await fixture({rows}).get()).body,{months:[]});
 const denied=fixture({rows,denied:true});assert.equal((await denied.get()).status,403);assert.equal(denied.pages(),0);
 const revoked=fixture({rows,sessions:[true,false]});assert.equal((await revoked.get()).status,403);
 const ambiguous=fixture({rows});assert.equal((await ambiguous.get("teamId="+team+"&teamId="+team)).status,400);assert.equal(ambiguous.pages(),0);
});
test("pay history rejects truncated, inconsistent, duplicate and foreign pages without publishing partial aggregates",async()=>{
 const rows=Array.from({length:501},(_,i)=>makeRow(i+1));
 for(const pageResponse of [
  ({data,count})=>({data:data.slice(0,1),count,error:null}),
  ({start,data,count})=>({data,count:start?count+1:count,error:null}),
  ({start,data,count})=>({data:start?[rows[0]]:data,count,error:null}),
  ({start,data,count})=>({data:start?[{...data[0],team_id:owner}]:data,count,error:null}),
  ({start,data,count})=>({data:start?[{...data[0],pay_status:"unknown"}]:data,count,error:null}),
  ({start,data,count})=>({data,count,error:start?{message:"denied"}:null}),
  ({data})=>({data,count:10001,error:null}),
 ]){
  const r=await fixture({rows,pageResponse}).get();assert.equal(r.status,503);assert.equal("months" in r.body,false);
 }
});
