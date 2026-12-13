import test from "node:test";
import assert from "node:assert/strict";
import {createMarketTransport,validMarketResponse} from "../lib/player-market-transport.mjs";
const id="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
const op={action:"jobs",position:"",offset:0};
const job={id,team_name:"Fixture",country:"Spain",title:"Guard",position:"PG",description:"Fixture",deadline:"2027-01-01T00:00:00Z", recruiter_username:"recruiter", recruiter_display_name:"Recruiter Name", recruiter_role:"manager"};
const response=data=>({ok:true,status:200,redirected:false,url:"https://hoopcheck.online/api/player-market",text:async()=>JSON.stringify({ok:true,data})});
const session={userId:id,token:"fixture-token"};
const base={enabled:true,ownerId:id,platform:"web",apiOrigin:"https://hoopcheck.online",getSession:async()=>session,fetcher:async()=>response([job])};
test("release gate and wrong account never send a request",async()=>{
 let sends=0;const fetcher=async()=>{sends++;return response([]);};
 assert.equal((await createMarketTransport({...base,enabled:false,fetcher})(op)).ok,false);
 assert.equal((await createMarketTransport({...base,getSession:async()=>({...session,userId:other}),fetcher})(op)).ok,false);
 assert.equal(sends,0);
});
test("response projection denies unexpected fields and invalid rows",()=>{
 assert.equal(validMarketResponse("jobs",[job]),true);
 assert.equal(validMarketResponse("jobs",[{...job,email:"secret@example.invalid"}]),false);
 assert.equal(validMarketResponse("jobs",[{...job,deadline:"invalid"}]),false);
 assert.equal(validMarketResponse("jobs",null),false);
 assert.equal(validMarketResponse("withdraw",false),false);
 assert.equal(validMarketResponse("withdraw",true),true);
});
test("fixed endpoints and bearer token are caller-bound",async()=>{
 const seen=[];const fetcher=async(url,init)=>{seen.push([url,init.headers.Authorization,init.redirect]);return response([job]);};
 assert.deepEqual(await createMarketTransport({...base,fetcher})(op),{ok:true,data:[job]});
 assert.equal((await createMarketTransport({...base,platform:"native",fetcher})(op)).ok,true);
 assert.deepEqual(seen,[["/api/player-market","Bearer fixture-token","error"],["https://hoopcheck.online/api/player-market","Bearer fixture-token","error"]]);
});
test("account or token changes discard responses",async()=>{
 for(const changed of [{...session,userId:other},{...session,token:"refreshed"}]){
  let reads=0;
  const getSession=async()=>++reads===1?session:changed;
  assert.equal((await createMarketTransport({...base,getSession})(op)).ok,false);
 }
 let reads=0;const getSession=async()=>++reads<3?session:{...session,userId:other};
 assert.equal((await createMarketTransport({...base,getSession})(op)).ok,false);
});
test("unavailable, aborted, and malformed results do not look successful",async()=>{
 const controller=new AbortController();controller.abort();
 assert.equal((await createMarketTransport(base)(op,controller.signal)).ok,false);
 assert.equal((await createMarketTransport({...base,fetcher:async()=>({ok:false,status:503})})(op)).ok,false);
 assert.equal((await createMarketTransport({...base,fetcher:async()=>response([{...job,private_note:"hidden"}])})(op)).ok,false);
});

test("transport refuses redirects, wrong origins, missing URLs and whitespace in bearer tokens",async()=>{
 for(const bad of [{redirected:true},{url:"https://other.example/api/player-market"},{url:""},{url:"https://hoopcheck.online/api/player-market?other=1"}]){
  assert.equal((await createMarketTransport({...base,fetcher:async()=>({...response([job]),...bad})})(op)).ok,false);
 }
 let sends=0;assert.equal((await createMarketTransport({...base,getSession:async()=>({...session,token:"bad token"}),fetcher:async()=>{sends++;return response([job]);}})(op)).ok,false);assert.equal(sends,0);
});
test("abort settles stalled session, transport and body reads even when dependency ignores signal",async()=>{
 for(const stage of ["session","fetch","body"]){
  const controller=new AbortController();let enter;const started=new Promise(resolve=>{enter=resolve;});const stall=()=>{enter();return new Promise(()=>{});};
  const request=createMarketTransport({...base,getSession:stage==="session"?stall:base.getSession,fetcher:stage==="fetch"?stall:async()=>({...response([job]),text:stage==="body"?stall:response([job]).text})})(op,controller.signal);
  await started;controller.abort();assert.equal((await request).ok,false);
 }
});
test("declared oversized response is refused before reading body",async()=>{
 let reads=0;const result=await createMarketTransport({...base,fetcher:async()=>({...response([job]),headers:new Headers({"content-length":"524289"}),text:async()=>{reads++;return "{}";}})})(op);assert.equal(result.ok,false);assert.equal(reads,0);
});
test("publish opt-in responses accept only the RPC null result",()=>{
 assert.equal(validMarketResponse("set_publish_opt_in",null),true);
 assert.equal(validMarketResponse("set_publish_opt_in",true),false);
 assert.equal(validMarketResponse("set_publish_opt_in",false),false);
 assert.equal(validMarketResponse("set_publish_opt_in",undefined),false);
});
test("jobs rows carry the live recruiter card fields", ()=>{
  assert.equal(validMarketResponse("jobs", [job]), true);
  assert.equal(validMarketResponse("jobs", [{...job, recruiter_username:null, recruiter_display_name:null, recruiter_role:null}]), true);
  const legacy={id, team_name:"Fixture", country:"Spain", title:"Guard", position:"PG", description:"Fixture", deadline:"2027-01-01T00:00:00Z"};
  assert.equal(validMarketResponse("jobs", [legacy]), false);
  assert.equal(validMarketResponse("jobs", [{...job, recruiter_role:42}]), false);
});

test("apply and withdraw require owner-bound persisted application readback across both platforms",async()=>{
 const row={id:other,opportunity_id:id,status:"submitted",submitted_at:"2026-12-12T00:00:00Z"};
 for(const platform of ["web","native"]){
  for(const [operation,write,confirmed] of [[{action:"apply",jobId:id,shareConsent:true},other,row],[{action:"withdraw",applicationId:other},true,{...row,status:"withdrawn"}]]){
   const calls=[];const transport=createMarketTransport({...base,platform,fetcher:async(url,init)=>{
    assert.equal(init.headers.Authorization,"Bearer fixture-token");const body=JSON.parse(init.body);calls.push(body);
    return response(calls.length===1?write:[confirmed]);
   }});
   assert.deepEqual(await transport(operation),{ok:true,data:write});
   assert.deepEqual(calls,[operation,{action:"my_applications"}]);
  }
 }
});
test("unconfirmed application changes fail closed without repeating mutations",async()=>{
 const row={id:other,opportunity_id:id,status:"submitted",submitted_at:"2026-12-12T00:00:00Z"};
 const operation={action:"apply",jobId:id,shareConsent:true};
 for(const read of [[],[{...row,opportunity_id:other}],[{...row,status:"withdrawn"}],[row,row],[{...row,private_note:"secret"}]]){
  const calls=[];const transport=createMarketTransport({...base,fetcher:async(url,init)=>{calls.push(JSON.parse(init.body));return response(calls.length===1?other:read);}});
  const result=await transport(operation);
  assert.equal(result.ok,false);assert.match(result.error,/Check Applications/);assert.deepEqual(calls,[operation,{action:"my_applications"}]);
 }
 let calls=0;let sessions=0;
 const result=await createMarketTransport({...base,getSession:async()=>++sessions===4?{...session,userId:other}:session,fetcher:async()=>response(++calls===1?other:[row])})(operation);
 assert.equal(result.ok,false);assert.equal(calls,2);
});

test("alert preference saves require exact owner-bound persisted readback without replay",async()=>{
 const operation={action:"set_alert_preferences",enabled:true,position:" PG ",country:" Spain "};
 for(const platform of ["web","native"]){
  for(const [data,ok] of [[{enabled:true,position:"PG",country:"Spain"},true],[{enabled:false,position:"PG",country:"Spain"},false],[{enabled:true,position:"SG",country:"Spain"},false]]){
   const calls=[];const transport=createMarketTransport({...base,platform,fetcher:async(url,init)=>{assert.equal(init.headers.Authorization,"Bearer fixture-token");calls.push(JSON.parse(init.body));return response(calls.length===1?null:data);}});
   assert.equal((await transport(operation)).ok,ok);assert.deepEqual(calls,[operation,{action:"my_alert_preferences"}]);
  }
 }
});

test("native configured acceptance origin never falls through to production",async()=>{
 const apiOrigin="https://acceptance.example.test",url=apiOrigin+"/api/player-market";let sends=0;
 const fetcher=async(target,init)=>{sends++;assert.equal(target,url);assert.equal(init.headers.Authorization,"Bearer fixture-token");return {...response([job]),url};};
 assert.equal((await createMarketTransport({...base,platform:"native",apiOrigin,fetcher})(op)).ok,true);assert.equal(sends,1);
 for(const bad of [undefined,"","http://acceptance.example.test","https://u:p@acceptance.example.test","https://acceptance.example.test:444","https://acceptance.example.test/path","https://acceptance.example.test?x=1","https://acceptance.example.test#x"]){
  assert.equal((await createMarketTransport({...base,platform:"native",apiOrigin:bad,getSession:async()=>assert.fail("credentials must not be read"),fetcher})(op)).ok,false);
 }assert.equal(sends,1);
 assert.equal((await createMarketTransport({...base,platform:"native",apiOrigin})(op)).ok,false);
});
test("lost or malformed write acknowledgment remains uncertain without mutation replay",async()=>{
 const ops=[[{action:"apply",jobId:id,shareConsent:true},/Check Applications/],[{action:"draft_job",teamId:id,title:"Guard",position:"PG",description:"Fixture",deadline:"2027-01-01T00:00:00Z"},/Refresh and check status/],[{action:"set_alert_preferences",enabled:true,position:"PG",country:"Spain"},/Refresh before retrying/]];
 for(const [operation,message] of ops){for(const kind of ["lost","bad-json","redirect"]){let calls=0;const result=await createMarketTransport({...base,fetcher:async()=>{calls++;if(kind==="lost")throw Error("lost");if(kind==="bad-json")return {...response(null),text:async()=>"{"};return {...response(null),redirected:true};}})(operation);assert.equal(result.ok,false);assert.match(result.error,message);assert.equal(calls,1);}}
});
test("applicant list validates opportunity scope and rejects duplicate or oversized pages",async()=>{
 const applicant={id:other,opportunity_id:id,player_id:other,display_name:"Fixture",position:"PG",years_pro:5,status:"submitted",submitted_at:"2026-12-12T00:00:00Z"};
 const request={action:"recruiter_applicants",jobId:id,offset:24};
 for(const rows of [[{...applicant,opportunity_id:other}],[applicant,applicant],Array.from({length:25},(_,i)=>({...applicant,id:"00000000-0000-4000-8000-"+String(i).padStart(12,"0")}))]){
  assert.equal((await createMarketTransport({...base,fetcher:async()=>response(rows)})(request)).ok,false);
 }
 assert.equal((await createMarketTransport({...base,fetcher:async()=>response([applicant])})(request)).ok,true);
});
test("recruiter writes retain original wire contract and single acknowledgment for shared confirmation helper",async()=>{
 let calls=0;const operation={action:"recruiter_transition",applicationId:other,status:"closed"};
 const result=await createMarketTransport({...base,fetcher:async(url,init)=>{calls++;assert.deepEqual(JSON.parse(init.body),operation);return response(true);}})(operation);
 assert.deepEqual(result,{ok:true,data:true});assert.equal(calls,1);
});
