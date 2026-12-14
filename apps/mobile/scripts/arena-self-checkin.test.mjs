import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {arenaSelfEndpoint,parseSelfReceipt,parseSelfHistory,readArenaSelfHistory,submitArenaSelf} from "../src/native/arenaSelfCheckIn.ts";
const game="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const receipt={mode:"self_reported",gameId:game,status:"self_reported"};
const row={gameId:game,recordedAt:"2026-12-10T00:00:00Z",status:"self_reported"};
const history={mode:"self_reported",attendance:[row]};
const response=body=>({ok:true,redirected:false,url:arenaSelfEndpoint,json:async()=>body});
test("receipt cannot claim verification or identify another game",()=>{
 assert.equal(parseSelfReceipt(receipt,game),"self_reported");
 for(const value of [{...receipt,status:"verified"},{...receipt,mode:"verified"},{...receipt,gameId:other},null,[]])assert.throws(()=>parseSelfReceipt(value,game));
});
test("history rejects verified rows, malformed dates, duplicates and excessive length",()=>{
 assert.deepEqual(parseSelfHistory(history),[row]);
 for(const attendance of [[{...row,status:"verified"}],[{...row,recordedAt:"invalid"}],[row,row],Array(51).fill(row)])assert.throws(()=>parseSelfHistory({mode:"self_reported",attendance}));
});
test("submit sends only game and explicit consent to independent endpoint",async()=>{
 let calls=0;
 const result=await submitArenaSelf(game,true,"token",new AbortController().signal,async(url,init)=>{
  calls++;assert.equal(url,arenaSelfEndpoint);assert.equal(init.headers.Authorization,"Bearer token");
  assert.deepEqual(JSON.parse(init.body),{action:"checkin",gameId:game,consent:true});return response(receipt);
 });
 assert.equal(result,"self_reported");assert.equal(calls,1);
 await assert.rejects(submitArenaSelf(game,false,"token",new AbortController().signal,async()=>{throw Error("unexpected fetch")}));
});
test("history never supplies caller identity",async()=>{
 const result=await readArenaSelfHistory("token",new AbortController().signal,async(url,init)=>{
  assert.equal(url,arenaSelfEndpoint);assert.deepEqual(JSON.parse(init.body),{action:"history"});return response(history);
 });
 assert.deepEqual(result,[row]);
});
test("redirects and unexpected response endpoints fail closed",async()=>{
 for(const override of [{redirected:true},{url:"https://fixture.invalid"},{ok:false}])await assert.rejects(submitArenaSelf(game,true,"token",new AbortController().signal,async()=>({...response(receipt),...override})));
});
test("abort settles a transport or response parser that ignores cancellation",async()=>{
 for(const request of [()=>new Promise(()=>{}),async()=>({...response(receipt),json:()=>new Promise(()=>{})})]){
  const controller=new AbortController();
  const pending=submitArenaSelf(game,true,"token",controller.signal,request);
  setTimeout(()=>controller.abort(),5);await assert.rejects(pending);
 }
});
test("native self surface is independent of verified feature flag",()=>{
 const source=readFileSync(new URL("../app/fan-live.tsx",import.meta.url),"utf8");
 const panel=readFileSync(new URL("../components/ArenaSelfAttendance.tsx",import.meta.url),"utf8");
 assert.match(source,/const selfAttendance=nativeArenaSelfEnabled && !!uid && account\.features\.canUseLiveGameHub/);
 assert.match(source,/selfAttendance&&active&&uid\?<ArenaSelfAttendance/);
 assert.match(source,/const venueAttendance=NATIVE2_ENABLED\.arenaCheckIn && !!uid && account\.features\.canUseLiveGameHub/);
 assert.match(source,/currentPanel==="attendance" \? <ScrollView/);
 assert.match(source,/venueAttendance&&active&&uid\?<ArenaAttendance/);
 assert.match(panel,/Unverified/);assert.doesNotMatch(panel,/NATIVE2_ENABLED\.arenaCheckIn/);
});

test("history matchup label is bound to the same game and never upgrades attendance",()=>{
 const gameDetails={gameId:game,homeName:"Home club",awayName:"Away club",status:"verified"};
 const enriched=parseSelfHistory({mode:"self_reported",attendance:[{...row,game:gameDetails}]});
 assert.deepEqual(enriched,[{...row,gameLabel:"Home club vs Away club"}]);
 assert.deepEqual(parseSelfHistory({mode:"self_reported",attendance:[{...row,game:{...gameDetails,gameId:other}}]}),[row]);
});
