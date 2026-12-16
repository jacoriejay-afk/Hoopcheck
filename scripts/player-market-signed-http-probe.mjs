#!/usr/bin/env node
/**
 * Disposable actual-schema Player Market signed HTTP probe.
 * No hosted targets, SQL, privileged keys, fixture creation, or API activation.
 * The reviewed combined execution candidate and genuine test accounts must
 * already be staged in the local Auth/PostgREST stack. Reads consume quotas.
 * This is a session/read boundary probe, not full mutation or release acceptance.
 */
import { validMarketResponse } from "../lib/player-market/player-market-transport.mjs";

const AUTH="http://127.0.0.1:54917";
const REST="http://127.0.0.1:54918";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const names=["PLAYER_AAL2","PLAYER_AAL1","RECRUITER","FAN","REVOKED"];
function need(ok,label){if(!ok)throw new Error(label);}
function claims(token){
 need(typeof token==="string"&&token.length<8192&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token),"Expected a bounded JWT");
 let c;try{c=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));}catch{throw new Error("Invalid JWT claims");}
 need(c&&c.role==="authenticated"&&UUID.test(c.sub)&&UUID.test(c.session_id)&&c.is_anonymous!==true&&!Object.hasOwn(c,"client_id"),"Unexpected fixture identity");
 need(Number.isSafeInteger(c.exp)&&c.exp>Math.floor(Date.now()/1000),"Fixture JWT must remain unexpired during session acceptance");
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
// A generic 401 can be caused by an invalid/expired JWT, not the database
// session guard. Require the actual canonical pre-request rejection.
function databaseDenied(r){return r.status===403&&r.data?.code==="42501";}
function sessionRevoked(r){return databaseDenied(r)&&r.data?.message==="Account session is unavailable";}
function mfaRequired(r){return databaseDenied(r)&&r.data?.hint==="mfa_required";}
// Use the same exact response contract as the first-party HTTP route and clients.
function sees(r,action,key,id) {
 return r.status===200&&validMarketResponse(action,r.data)&&r.data.filter(row=>row[key]===id).length===1;
}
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
 need(sees(player,"jobs","id",c.job),"Player cannot read the expected visible job");
 console.log("PASS eligible player sees approved fixture job");
 const recruiter=await rpc(c.tokens.RECRUITER,teams);
 need(sees(recruiter,"recruiter_teams","team_id",c.team),"Recruiter cannot read expected authorized team");
 console.log("PASS recruiter sees authorized fixture team");
 for(const [label,token,operation] of [
  ["guest",undefined,jobs],["fan",c.tokens.FAN,jobs],
  ["MFA incomplete",c.tokens.PLAYER_AAL1,jobs],["revoked",c.tokens.REVOKED,jobs],
  ["player recruiter operation",c.tokens.PLAYER_AAL2,teams],
  ["recruiter player operation",c.tokens.RECRUITER,{action:"my_applications"}]
 ]){
  const result=await rpc(token,operation);
  const correct=label==="revoked"?sessionRevoked(result):label==="MFA incomplete"?mfaRequired(result):label==="guest"?denied(result):databaseDenied(result);
  need(correct,"Expected specific access denial: "+label);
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
 const token=(n,aal="aal2",exp=Math.floor(Date.now()/1000)+3600)=>"header."+Buffer.from(JSON.stringify({role:"authenticated",sub:id(n),session_id:id(n),aal,exp})).toString("base64url")+".signature";
 const e={HOOPCHECK_PM_ACCEPTANCE_MODE:"disposable-loopback",HOOPCHECK_PM_AUTH_URL:AUTH,HOOPCHECK_PM_REST_URL:REST,HOOPCHECK_PM_JOB_ID:id(5),HOOPCHECK_PM_TEAM_ID:id(6),
 HOOPCHECK_PM_PLAYER_AAL2_TOKEN:token(1),HOOPCHECK_PM_PLAYER_AAL1_TOKEN:token(1,"aal1"),HOOPCHECK_PM_RECRUITER_TOKEN:token(2),HOOPCHECK_PM_FAN_TOKEN:token(3),HOOPCHECK_PM_REVOKED_TOKEN:token(4)};
 config(e);
 for(const patch of [{HOOPCHECK_PM_ACCEPTANCE_MODE:""},{HOOPCHECK_PM_AUTH_URL:"https://hoopcheck.online"},{HOOPCHECK_PM_REST_URL:REST+"/"},{VERCEL:"1"},{HOOPCHECK_PM_FAN_TOKEN:token(2)},{HOOPCHECK_PM_PLAYER_AAL1_TOKEN:token(1)},{HOOPCHECK_PM_REVOKED_TOKEN:"invalid"},{HOOPCHECK_PM_REVOKED_TOKEN:token(4,"aal2",1)}]){
  let rejected=false;try{config({...e,...patch});}catch{rejected=true;}need(rejected,"Unsafe fixture configuration accepted");
 }
 need(denied({status:403})&&!denied({status:404})&&!denied({status:500})&&!denied({status:200}),"Denial predicate incorrect");
 need(sessionRevoked({status:403,data:{code:"42501",message:"Account session is unavailable"}}),"Expected revocation evidence rejected");
 need(mfaRequired({status:403,data:{code:"42501",hint:"mfa_required"}}),"Expected MFA evidence rejected");
 for(const wrong of [{status:401,data:{code:"PGRST301"}},{status:403,data:{code:"42501",message:"permission denied"}},{status:200,data:false},{status:500}]){
  need(!sessionRevoked(wrong)&&!mfaRequired(wrong),"Unrelated denial counted as specific session evidence");
 }
 need(!databaseDenied({status:403,data:{code:"PGRST301"}}),"Invalid JWT counted as role evidence");
 const team={team_id:id(6),team_name:"Disposable team",country:null};
 const job={id:id(5),team_name:team.team_name,country:null,title:"Fixture vacancy",position:"Guard",
  description:"Disposable fixture",deadline:"2027-01-01T00:00:00Z",recruiter_username:null,
  recruiter_display_name:null,recruiter_role:"manager"};
 need(sees({status:200,data:[job]},"jobs","id",id(5)),"Valid fixture job was rejected");
 need(sees({status:200,data:[team]},"recruiter_teams","team_id",id(6)),"Valid fixture team was rejected");
 for(const data of [[{id:id(5)}],[job,job],[{...job,private_notes:"must not escape"}]]) {
  need(!sees({status:200,data},"jobs","id",id(5)),"Incompatible jobs response counted as functional acceptance");
 }
 need(!sees({status:200,data:[{id:id(6)}]},"recruiter_teams","team_id",id(6)),"Obsolete team shape counted as functional acceptance");
 console.log("PASS offline configuration, denial guards and exact response shapes; no HTTP performed");
}
try{if(process.argv.includes("--self-test"))selfTest();else await run(process.env);}
catch{console.error("FAIL Player Market probe; inspect local fixture setup and redacted acceptance logs. No tokens or response bodies printed.");process.exitCode=1;}
