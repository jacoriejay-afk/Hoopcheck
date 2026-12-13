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

test("profile follow validates target-specific reads and POST receipt",async()=>{
 const signal=new AbortController().signal,origin="https://hoopcheck.online";
 const lookup={kind:"read-target",targetType:"team",targetId:id};
 const follow={...lookup,kind:"follow-target"};
 const calls=[];
 const found=await requestWatchlist(origin,"token",lookup,signal,async(url,opts)=>{calls.push([url,opts]);return Response.json({entries:[row]})});
 assert.equal(found[0].targetId,id);assert.equal(new URL(calls[0][0]).searchParams.get("targetId"),id);
 const saved=await requestWatchlist(origin,"token",follow,signal,async(url,opts)=>{assert.equal(opts.method,"POST");assert.deepEqual(JSON.parse(opts.body),{targetType:"team",targetId:id});return Response.json({entry:row})});
 assert.equal(saved[0].follow,true);
 await assert.rejects(requestWatchlist(origin,"token",follow,signal,async()=>Response.json({entry:{...row,follow:false}})));
 await assert.rejects(requestWatchlist(origin,"token",lookup,signal,async()=>Response.json({entries:[{...row,targetType:"coach"}]})));
 await assert.rejects(requestWatchlist(origin,"token",{...follow,targetId:"bad"},signal,async()=>{throw Error("must not fetch")}));
});

test("women's canonical team side is retained and invalid side rejected",()=>{
 const womens={...row,targetSide:"womens"};
 assert.deepEqual(parseWatchlist({entries:[womens]}),[womens]);
 assert.throws(()=>parseWatchlist({entries:[{...row,targetSide:"unknown"}]}));
});

test("advanced mute is a confirmed preference and older responses remain compatible",async()=>{
 const signal=new AbortController().signal, origin="https://hoopcheck.online";
 const muted={...row,muted:true};
 assert.deepEqual(parseWatchlist({entries:[muted]}),[muted]);
 assert.throws(()=>parseWatchlist({entries:[{...row,muted:"true"}]}));
 const action={kind:"update",id,key:"muted",value:true};
 const saved=await requestWatchlist(origin,"token",action,signal,async(url,opts)=>{assert.deepEqual(JSON.parse(opts.body),{id,patch:{muted:true}});return Response.json({entry:muted})});
 assert.equal(saved[0].muted,true);
 await assert.rejects(requestWatchlist(origin,"token",action,signal,async()=>Response.json({entry:row})));
 await assert.rejects(requestWatchlist(origin,"token",action,signal,async()=>Response.json({entry:{...muted,muted:false}})));
});

test("explicit alert availability is preserved; unknown or duplicate keys fail closed",()=>{
 const supportedAlerts=["alert_reviews","alert_ratings","alert_updates"];
 assert.deepEqual(parseWatchlist({entries:[{...row,supportedAlerts}]}),[{...row,supportedAlerts}]);
 for(const value of [["unknown"],["alert_reviews","alert_reviews"],null])assert.throws(()=>parseWatchlist({entries:[{...row,supportedAlerts:value}]}));
 assert.throws(()=>parseWatchlist({entries:[row,{...row,id:"22222222-2222-4222-8222-222222222222"}]}));
});

test("dedicated watchlist confirms persisted exact-target changes without accepting unrelated option loss",async()=>{
 const {confirmWatchlistReadback}=await import("../src/native/watchlistClient.ts");
 const action={kind:"update",id,key:"muted",value:true},saved={...row,muted:true},other={...saved,alerts:{...saved.alerts,alert_pay_warning:true}};
 assert.equal(confirmWatchlistReadback(action,row,[saved],[saved]),true);
 for(const rows of [[],[other],[{...saved,muted:false}],[{...saved,targetType:"coach"}],[{...saved,id:"22222222-2222-4222-8222-222222222222"}]])assert.equal(confirmWatchlistReadback(action,row,[saved],rows),false);
 assert.equal(confirmWatchlistReadback({kind:"remove",id},row,[],[]),true);
 assert.equal(confirmWatchlistReadback({kind:"remove",id},row,[],[row]),false);
 assert.throws(()=>parseWatchlist({entries:[{...row,targetType:["team"]}]}));
 assert.throws(()=>parseWatchlist({entries:[{...row,user_id:id}]}));
 assert.throws(()=>parseWatchlist({entries:[{...row,alerts:{...row.alerts,private:true}}]}));
});
