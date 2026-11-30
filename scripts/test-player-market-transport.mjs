import test from "node:test";
import assert from "node:assert/strict";
import {createMarketTransport,validMarketResponse} from "../lib/player-market-transport.mjs";
const id="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
const op={action:"jobs",position:"",offset:0};
const job={id,team_name:"Fixture",country:"Spain",title:"Guard",position:"PG",description:"Fixture",deadline:"2027-01-01T00:00:00Z"};
const response=data=>({ok:true,status:200,text:async()=>JSON.stringify({ok:true,data})});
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
