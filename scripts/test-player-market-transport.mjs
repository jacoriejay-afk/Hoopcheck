import test from "node:test";
import assert from "node:assert/strict";
import {createMarketTransport,validMarketResponse} from "../lib/player-market-transport.mjs";
const id="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
const op={action:"jobs",position:"",offset:0};
const job={id,team_name:"Fixture",country:"Spain",title:"Guard",position:"PG",description:"Fixture",deadline:"2027-01-01T00:00:00Z", recruiter_username:"recruiter", recruiter_display_name:"Recruiter Name", recruiter_role:"manager"};
const response=data=>({ok:true,status:200,redirected:false,url:"https://hoopcheck.online/api/player-market",text:async()=>JSON.stringify({ok:true,data})});
const session={userId:id,token:"fixture-token"};
const base={enabled:true,ownerId:id,platform:"web",getSession:async()=>session,fetcher:async()=>response([job])};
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
