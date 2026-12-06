import assert from "node:assert/strict";
import {test} from "node:test";
import {requestWatchlist,parseWatchlist,alertKeys} from "../src/native/watchlistClient.ts";
const id="12345678-1234-1234-1234-123456789abc";
const row={id,targetType:"team",targetId:id,targetName:"Team",notify:true,follow:true,createdAt:"2026-12-06",alerts:Object.fromEntries(alertKeys.map(k=>[k,false]))};
test("watchlist validates real entries and denies malformed or duplicate rows",()=>{
 assert.deepEqual(parseWatchlist({entries:[row]}),[row]);
 for(const payload of [{entries:[row,row]},{entries:[{...row,id:"bad"}]},{entries:[{...row,alerts:{}}]},{entries:[{...row,targetType:"player"}]}])assert.throws(()=>parseWatchlist(payload));
});
test("watchlist uses bearer and bounded HTTPS origin; mutation requires matching receipt",async()=>{
 const signal=new AbortController().signal;
 const calls=[];
 const fetcher=async(url,opts)=>{calls.push([url,opts]);return Response.json({entry:{...row,notify:false}})};
 const action={kind:"update",id,key:"notify",value:false};
 assert.equal((await requestWatchlist("https://hoopcheck.online","token",action,signal,fetcher))[0].notify,false);
 assert.equal(calls[0][0],"https://hoopcheck.online/api/watchlist");
 assert.equal(calls[0][1].headers.Authorization,"Bearer token");
 assert.equal(calls[0][1].redirect,"error");
 assert.equal(calls[0][1].cache,"no-store");
 await assert.rejects(requestWatchlist("http://hoopcheck.online","token",action,signal,fetcher));
 await assert.rejects(requestWatchlist("https://hoopcheck.online","token",{...action,value:true},signal,fetcher));
 await assert.rejects(requestWatchlist("https://hoopcheck.online","token",{kind:"remove",id},signal,async()=>Response.json({deleted:false})));
 assert.deepEqual(await requestWatchlist("https://hoopcheck.online","token",{kind:"remove",id},signal,async()=>Response.json({deleted:true})),[]);
});
