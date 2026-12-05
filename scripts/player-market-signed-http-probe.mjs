#!/usr/bin/env node
/**
 * Disposable actual-schema Player Market signed HTTP probe.
 * No hosted targets, SQL, privileged keys, fixture creation, or API activation.
 * The reviewed combined execution candidate and genuine test accounts must
 * already be staged in the local Auth/PostgREST stack. Reads consume quotas.
 * This is a session/read boundary probe, not full mutation or release acceptance.
 */
const AUTH="http://127.0.0.1:54917";
const REST="http://127.0.0.1:54918";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const names=["PLAYER_AAL2","PLAYER_AAL1","RECRUITER","FAN","REVOKED"];
function need(ok,label){if(!ok)throw new Error(label);}
function claims(token){
 need(typeof token==="string"&&token.length<8192&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token),"Expected a bounded JWT");
 let c;try{c=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));}catch{throw new Error("Invalid JWT claims");}
 need(c&&c.role==="authenticated"&&UUID.test(c.sub)&&UUID.test(c.session_id)&&c.is_anonymous!==true&&!Object.hasOwn(c,"client_id"),"Unexpected fixture identity");
 return c;
}
function config(env){
 need(env.HOOPCHECK_PM_ACCEPTANCE_MODE==="disposable-loopback","Explicit disposable-loopback opt-in required");
 need(env.HOOPCHECK_PM_AUTH_URL===AUTH&&env.HOOPCHECK_PM_REST_URL===REST,"Only fixed loopback Auth and REST origins allowed");
 need(!env.VERCEL&&!env.VERCEL_ENV&&env.NODE_ENV!=="production","Hosted or production process forbidden");
 need(UUID.test(env.HOOPCHECK_PM_JOB_ID??"")&&UUID.test(env.HOOPCHECK_PM_TEAM_ID??""),"Known disposable job and team IDs required");
 const tokens=Object.fromEntries(names.map(n=>[n,env["HOOPCHECK_PM_"+n+"_TOKEN"]]));
 const identities=Object.fromEntries(names.map(n=>[n,claims(tokens[n])]));
 need(identities.PLAYER_AAL1.aal==="aal1"&&identities.PLAYER_AAL2.aal==="aal2"&&identities.PLAYER_AAL1.sub===identities.PLAYER_AAL2.sub,"Enrolled player AAL1 and AAL2 must share the same subject");
 need(new Set([identities.PLAYER_AAL2.sub,identities.RECRUITER.sub,identities.FAN.sub,identities.REVOKED.sub]).size===4,"Four distinct disposable subjects required");
 return {tokens,identities,job:env.HOOPCHECK_PM_JOB_ID,team:env.HOOPCHECK_PM_TEAM_ID};
}
async function request(url,token,body){
 need(url===AUTH+"/user"||url===REST+"/rpc/player_market_execute","Unreviewed endpoint");
 const headers={Accept:"application/json"};
 if(token)headers.Authorization="Bearer "+token;
 if(body!==undefined)headers["Content-Type"]="application/json";
 const r=await fetch(url,{method:body===undefined?"GET":"POST",headers,body:body===undefined?undefined:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(12000)});
 return {status:r.status,data:await r.json().catch(()=>null)};
}
function denied(r){return r.status===401||r.status===403||(r.status===400&&r.data?.code==="42501");}
function rows(r){return r.status===200&&Array.isArray(r.data);}
async function run(env){
 const c=config(env);
 const rpc=(token,operation)=>request(REST+"/rpc/player_market_execute",token,{p_operation:operation});
 const jobs={action:"jobs",position:"",offset:0};
 const teams={action:"recruiter_teams"};
 for(const n of ["PLAYER_AAL2","PLAYER_AAL1","RECRUITER","FAN"]){
  const r=await request(AUTH+"/user",c.tokens[n]);
  need(r.status===200&&r.data?.id===c.identities[n].sub,"Auth identity mismatch: "+n);
  console.log("PASS Auth verified "+n);
 }
 const player=await rpc(c.tokens.PLAYER_AAL2,jobs);
 need(rows(player)&&player.data.some(j=>j.id===c.job),"Player cannot read the expected visible job");
 console.log("PASS eligible player sees approved fixture job");
 const recruiter=await rpc(c.tokens.RECRUITER,teams);
 need(rows(recruiter)&&recruiter.data.some(t=>t.id===c.team||t.team_id===c.team),"Recruiter cannot read expected authorized team");
 console.log("PASS recruiter sees authorized fixture team");
 for(const [label,token,operation] of [
  ["guest",undefined,jobs],["fan",c.tokens.FAN,jobs],
  ["MFA incomplete",c.tokens.PLAYER_AAL1,jobs],["revoked",c.tokens.REVOKED,jobs],
  ["player recruiter operation",c.tokens.PLAYER_AAL2,teams],
  ["recruiter player operation",c.tokens.RECRUITER,{action:"my_applications"}]
 ]){
  need(denied(await rpc(token,operation)),"Expected access denial: "+label);
  console.log("PASS denied "+label);
 }
 const malformed=await rpc(c.tokens.PLAYER_AAL2,{...jobs,actor:c.identities.RECRUITER.sub});
 need(malformed.status===400&&malformed.data?.code==="22023","Caller-supplied identity not rejected");
 console.log("PASS caller-supplied identity rejected");
 console.log("PASS signed session/read boundary only; mutations, quotas, rollback and activation are separate gates");
}
function selfTest(){
 const fixture="00000000-0000-4000-8000-000000000001";
 const id=n=>fixture.slice(0,-1)+n;
 const token=(n,aal="aal2")=>"header."+Buffer.from(JSON.stringify({role:"authenticated",sub:id(n),session_id:id(n),aal})).toString("base64url")+".signature";
 const e={HOOPCHECK_PM_ACCEPTANCE_MODE:"disposable-loopback",HOOPCHECK_PM_AUTH_URL:AUTH,HOOPCHECK_PM_REST_URL:REST,HOOPCHECK_PM_JOB_ID:id(5),HOOPCHECK_PM_TEAM_ID:id(6),
 HOOPCHECK_PM_PLAYER_AAL2_TOKEN:token(1),HOOPCHECK_PM_PLAYER_AAL1_TOKEN:token(1,"aal1"),HOOPCHECK_PM_RECRUITER_TOKEN:token(2),HOOPCHECK_PM_FAN_TOKEN:token(3),HOOPCHECK_PM_REVOKED_TOKEN:token(4)};
 config(e);
 for(const patch of [{HOOPCHECK_PM_ACCEPTANCE_MODE:""},{HOOPCHECK_PM_AUTH_URL:"https://hoopcheck.online"},{HOOPCHECK_PM_REST_URL:REST+"/"},{VERCEL:"1"},{HOOPCHECK_PM_FAN_TOKEN:token(2)},{HOOPCHECK_PM_PLAYER_AAL1_TOKEN:token(1)},{HOOPCHECK_PM_REVOKED_TOKEN:"invalid"}]){
  let rejected=false;try{config({...e,...patch});}catch{rejected=true;}need(rejected,"Unsafe fixture configuration accepted");
 }
 need(denied({status:403})&&!denied({status:404})&&!denied({status:500})&&!denied({status:200}),"Denial predicate incorrect");
 console.log("PASS offline configuration and denial guards; no HTTP performed");
}
try{if(process.argv.includes("--self-test"))selfTest();else await run(process.env);}
catch{console.error("FAIL Player Market probe; inspect local fixture setup and redacted acceptance logs. No tokens or response bodies printed.");process.exitCode=1;}
