import test from "node:test";
import assert from "node:assert/strict";
import {parseMarketOperation,marketRoleAllows,marketMutationSucceeded} from "../lib/player-market-request.mjs";
const id="00000000-0000-4000-8000-000000000001";
const draft={action:"draft_job",teamId:id,title:"Point guard",position:"PG",description:"Fixture",deadline:"2027-01-01T00:00:00Z"};
test("allowlisted contract only",()=>{
 assert.deepEqual(parseMarketOperation(draft),draft);
 for(const input of [null,[],{}, {action:"constructor"},{action:"__proto__"},{...draft,userId:id},{...draft,status:"active"},{...draft,deadline:"2026-02-30T00:00:00Z"},{...draft,description:"x".repeat(4001)},{action:"jobs",position:"PG",offset:-1},{action:"jobs",position:"PG",offset:10001},{action:"apply",jobId:id,shareConsent:false},{action:"set_availability",days:0,regions:["Europe"],from:null},{action:"set_availability",days:30,regions:[],from:null},{action:"recruiter_transition",applicationId:id,status:"withdrawn"}])assert.equal(parseMarketOperation(input),null);
 assert.deepEqual(parseMarketOperation({action:"set_availability",days:0,regions:[],from:null}),{action:"set_availability",days:0,regions:[],from:null});
});
test("role separation",()=>{
 for(const role of ["fan","admin",null,undefined])for(const action of ["jobs","apply","draft_job"])assert.equal(marketRoleAllows(role,action),false);
 assert.equal(marketRoleAllows("player","apply"),true);
 assert.equal(marketRoleAllows("player","draft_job"),false);
 assert.equal(marketRoleAllows("manager","draft_job"),true);
 assert.equal(marketRoleAllows("team_manager","draft_job"),false);
 assert.equal(marketRoleAllows("agent","apply"),false);
 assert.equal(marketRoleAllows("coach","constructor"),false);
});
test("do not report success for rejected or missing mutations",()=>{
 for(const a of ["withdraw","close_job","recruiter_transition"]){assert.equal(marketMutationSucceeded(a,true),true);assert.equal(marketMutationSucceeded(a,false),false);assert.equal(marketMutationSucceeded(a,null),false);}
 assert.equal(marketMutationSucceeded("apply",id),true);
 assert.equal(marketMutationSucceeded("apply",null),false);
 assert.equal(marketMutationSucceeded("save_job",null),true);
 assert.equal(marketMutationSucceeded("save_job",undefined),false);
});

test("alert controls remain player-only and explicit",()=>{
 const pref={action:"set_alert_preferences",enabled:true,position:"PG",country:"Spain"};
 assert.deepEqual(parseMarketOperation(pref),pref);
 assert.equal(parseMarketOperation({...pref,enabled:1}),null);
 assert.equal(parseMarketOperation({...pref,userId:id}),null);
 assert.equal(parseMarketOperation({...pref,country:"x".repeat(81)}),null);
 assert.equal(marketRoleAllows("player","my_matching_alerts"),true);
 assert.equal(marketRoleAllows("agent","my_matching_alerts"),false);
 assert.equal(marketRoleAllows("fan","set_alert_preferences"),false);
 assert.equal(marketMutationSucceeded("dismiss_alert",false),false);
 assert.equal(marketMutationSucceeded("dismiss_alert",true),true);
});
test("recruiter publish opt-in is recruiter-only and explicit",()=>{
 assert.deepEqual(parseMarketOperation({action:"set_publish_opt_in",publish:true}),{action:"set_publish_opt_in",publish:true});
 assert.deepEqual(parseMarketOperation({action:"set_publish_opt_in",publish:false}),{action:"set_publish_opt_in",publish:false});
 for(const input of [{action:"set_publish_opt_in"},{action:"set_publish_opt_in",publish:"true"},{action:"set_publish_opt_in",publish:1},{action:"set_publish_opt_in",publish:null},{action:"set_publish_opt_in",publish:true,userId:id},{action:"set_publish_opt_in",publish:true,playerId:id}])assert.equal(parseMarketOperation(input),null);
 for(const role of ["coach","agent","scout","manager"])assert.equal(marketRoleAllows(role,"set_publish_opt_in"),true);
 assert.equal(marketRoleAllows("player","set_publish_opt_in"),false);
 assert.equal(marketRoleAllows("fan","set_publish_opt_in"),false);
 assert.equal(marketMutationSucceeded("set_publish_opt_in",null),true);
 assert.equal(marketMutationSucceeded("set_publish_opt_in",true),false);
 assert.equal(marketMutationSucceeded("set_publish_opt_in",undefined),false);
});
