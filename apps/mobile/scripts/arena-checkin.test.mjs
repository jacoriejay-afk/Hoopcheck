import assert from "node:assert/strict";
import {test} from "node:test";
import {parseArenaVenue,parseArenaCheckIn,submitArenaCheckIn,arenaCheckInEndpoint} from "../src/native/arenaCheckIn.ts";
const gameId="11111111-1111-4111-8111-111111111111",venueId="22222222-2222-4222-8222-222222222222",venue={gameId,venueId,venueName:"Synthetic arena"};
test("trusted venue response and result must match the selected game",()=>{
 assert.deepEqual(parseArenaVenue(venue,gameId),venue);
 assert.throws(()=>parseArenaVenue({...venue,gameId:venueId},gameId));
 assert.equal(parseArenaCheckIn({gameId,venueId,status:"pending"},venue),"pending");
 assert.throws(()=>parseArenaCheckIn({gameId,venueId:gameId,status:"verified"},venue));
});
test("manual check-in requires consent and transmits no location coordinates or owner id",async()=>{
 let calls=0;const request=async(url,options)=>{calls++;assert.equal(url,arenaCheckInEndpoint);assert.equal(options.redirect,"error");assert.deepEqual(JSON.parse(options.body),{action:"checkin",gameId,venueId,consent:true});return {ok:true,redirected:false,url:arenaCheckInEndpoint,json:async()=>({gameId,venueId,status:"pending"})};};
 const signal=new AbortController().signal;
 await assert.rejects(submitArenaCheckIn(venue,false,"token",signal,request));assert.equal(calls,0);
 assert.equal(await submitArenaCheckIn(venue,true,"token",signal,request),"pending");assert.equal(calls,1);
});

test("Arena refuses redirected, wrong-endpoint and oversized-bearer requests",async()=>{
 const signal=new AbortController().signal;
 const valid={ok:true,redirected:false,url:arenaCheckInEndpoint,json:async()=>({gameId,venueId,status:"pending"})};
 for(const invalid of [{...valid,redirected:true},{...valid,url:"https://other.example/api/native2/arena-checkin"},{...valid,url:""}]){
  await assert.rejects(submitArenaCheckIn(venue,true,"token",signal,async()=>invalid));
 }
 await assert.rejects(submitArenaCheckIn(venue,true,"x".repeat(8193),signal,async()=>{throw Error("unexpected request")} ),/Check-in unavailable/);
});
