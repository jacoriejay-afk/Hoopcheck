import test from "node:test";
import assert from "node:assert/strict";
import {confirmRecruiterMutation} from "../../../lib/player-market/player-market-client.ts";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const job={id:id(1),team_id:id(2),title:"Guard",position:"PG",status:"draft",deadline:"2027-01-01T00:00:00.000Z"};
const applicant={id:id(3),opportunity_id:job.id,status:"submitted"};
const scope={jobOffset:24,applicantOffset:48,selected:job.id,jobs:[job],applicants:[applicant]};
const draft={action:"draft_job",teamId:job.team_id,title:job.title,position:job.position,description:"Fixture",deadline:job.deadline};
const close={action:"close_job",jobId:job.id,filled:false};
const transition={action:"recruiter_transition",applicationId:applicant.id,status:"shortlisted"};
const run=async(op,write,rows,context=scope)=>{
 const calls=[],transport=async op=>{calls.push(op);return {ok:true,data:calls.length===1?write:rows};};
 const result=await confirmRecruiterMutation(transport,op,context,new AbortController().signal);
 return {calls,result};
};
test("recruiter draft and closure read exact authorized persisted records",async()=>{
 for(const [op,write,rows,read] of [[draft,job.id,[job],{action:"recruiter_jobs",offset:0}],[close,true,[{...job,status:"closed"}],{action:"recruiter_jobs",offset:24}]]){
  const {calls,result}=await run(op,write,rows);assert.deepEqual(result,{ok:true,data:"confirmed"});assert.deepEqual(calls,[op,read]);
 }
 for(const rows of [[],[{...job,team_id:id(5)}],[{...job,status:"active"}],[job,job]]){const r=await run(draft,job.id,rows);assert.equal(r.result.ok,false);assert.equal(r.calls.length,2);}
});
test("applicant transition confirms scoped exact state and never reads foreign applications",async()=>{
 const r=await run(transition,true,[{...applicant,status:"shortlisted"}]);assert.deepEqual(r.result,{ok:true,data:"confirmed"});assert.deepEqual(r.calls,[transition,{action:"recruiter_applicants",jobId:job.id,offset:48}]);
 for(const rows of [[],[applicant],[{...applicant,status:"shortlisted",opportunity_id:id(8)}]])assert.equal((await run(transition,true,rows)).result.ok,false);
 assert.equal((await run(transition,true,[],{...scope,applicants:[]})).calls.length,0);
});
test("closed applicant absence is only an acknowledgement, never persisted confirmation",async()=>{
 const op={...transition,status:"closed"};
 assert.deepEqual((await run(op,true,[])).result,{ok:true,data:"acknowledged"});
 assert.equal((await run(op,true,[applicant])).result.ok,false);
});
