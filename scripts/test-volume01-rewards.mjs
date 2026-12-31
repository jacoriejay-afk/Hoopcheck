import test from "node:test";
import assert from "node:assert/strict";
import {parseAction,parseState,parseDisplay,weekDays,MILESTONES,SHOP} from "../lib/rewards/volume01.ts";
import {ownerRewards,publicRewards,rewardsRequest} from "../lib/rewards/client.ts";
import {parseRewardsExport,rewardsExportDocument} from "../lib/rewards/export.ts";
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const base={season:"vol01",startsOn:"2026-12-18",endsOn:"2027-03-17",today:"2026-12-20",status:"active",points:110,earned:110,streak:3,best:3,checkedIn:true,days:[{day:"2026-12-20",protected:false}],weekly:3,unlocks:["rookie"],badge:"rookie",style:null,rankOptIn:false,rank:null,protectionAvailable:false,canProtect:false,reelRewards:false,arenaRewards:false};
test("valid shared state and 7-day UTC rail",()=>{
 const s=parseState(base);assert.ok(s);assert.equal(weekDays(s).length,7);assert.equal(weekDays(s).at(-1).status,"checked");
 assert.equal(MILESTONES.at(-1).days,90);assert.equal(SHOP.filter(x=>x.available).length,2);
});
test("malformed or forged snapshots fail closed",()=>{
 for(const delta of [{points:-1},{points:111},{best:2},{streak:91},{startsOn:"2026-13-01"},{endsOn:"2027-03-18"},{badge:"founder"},{style:"gold-kit"},{unlocks:["rookie","rookie"]},{rank:1},{days:[{day:"2026-12-21",protected:false}]}])assert.equal(parseState({...base,...delta}),null,JSON.stringify(delta));
 assert.equal(parseDisplay({badge:"premium",style:null}),null);
});
test("client cannot select membership, price, actor or date",()=>{
 for(const x of [{action:"redeem",value:"premium-7"},{action:"redeem",value:"spotlight"},{action:"checkin",value:"2026-12-19"},{action:"checkin",value:null,points:500},{action:"sync",value:null,owner},{action:"badge",value:"founder"},{action:"rank",value:"yes"}])assert.equal(parseAction(x),null);
 assert.deepEqual(parseAction({action:"redeem",value:"gold-kit"}),{action:"redeem",value:"gold-kit"});
 assert.deepEqual(parseAction({action:"badge",value:null}),{action:"badge",value:null});
});
const session=id=>({data:{session:{user:{id},access_token:"synthetic-session"}},error:null});
const args={endpoint:"https://hoopcheck.online/api/rewards",owner,signal:new AbortController().signal,getSession:async()=>session(owner)};
test("owner transport sends only action and token; session checked twice",async()=>{
 let seen=0;
 const s=await ownerRewards({...args,getSession:async()=>{seen++;return session(owner);},action:{action:"checkin",value:null},fetcher:async(url,options)=>{
  assert.equal(url,args.endpoint);assert.equal(options.redirect,"error");assert.equal(options.headers.Authorization,"Bearer synthetic-session");
  assert.deepEqual(JSON.parse(options.body),{action:"checkin",value:null});return new Response(JSON.stringify(base));
 }});
 assert.equal(s.points,110);assert.equal(seen,2);
});
test("identity changes, invalid destination and unavailable redemption fail closed",async()=>{
 let seen=0;
 await assert.rejects(()=>ownerRewards({...args,getSession:async()=>session(seen++?other:owner),fetcher:async()=>new Response(JSON.stringify(base))}),/Session changed/);
 await assert.rejects(()=>rewardsRequest({...args,endpoint:"http://hoopcheck.online/api/rewards"}),/Invalid rewards service/);
 await assert.rejects(()=>ownerRewards({...args,fetcher:async()=>new Response("{}",{status:409})}),/Rewards unavailable/);
});
test("public reward projection excludes balances and unrelated data",async()=>{
 const result=await publicRewards({...args,profile:other,fetcher:async(url)=>{assert.equal(new URL(url).searchParams.get("profileId"),other);return new Response(JSON.stringify({display:{badge:"tipoff",style:null,points:9999}}));}});
 assert.deepEqual(result,{badge:"tipoff",style:null});
});
test("rewards export contains only the owner's approved projection",()=>{
 const stamp="2026-12-31T12:00:00+00:00";
 const data={days:[{day:"2026-12-31",protected:false}],
  ledger:[{kind:"checkin",source_key:"2026-12-31",points:10,created_at:stamp}],
  unlocks:[{reward_id:"rookie",earned_at:stamp}],
  preferences:{badge:"rookie",style:null,rank_opt_in:false},protection:null};
 assert.deepEqual(parseRewardsExport(data),data);
 assert.equal(rewardsExportDocument(data).scope,"volume01_rewards_only");
 for(const invalid of [
  {...data,owner_id:owner},{...data,days:[{day:"2026-02-30",protected:false}]},
  {...data,ledger:[{...data.ledger[0],owner_id:other}]},
  {...data,ledger:[{...data.ledger[0],points:-10}]},
  {...data,unlocks:[{reward_id:"founder",earned_at:stamp}]},
  {...data,preferences:{...data.preferences,private_note:"unexpected"}},
 ]){assert.equal(parseRewardsExport(invalid),null);assert.throws(()=>rewardsExportDocument(invalid));}
});
