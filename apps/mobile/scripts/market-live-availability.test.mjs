import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { marketMembershipNeedsReview, readMarketAccess } from "../src/native/playerMarketAccess.ts";
import { liveScheduleView } from "../src/native/liveScheduleView.ts";

const id = "11111111-1111-4111-8111-111111111111";
const activeSession = {user:{id},access_token:"first-token"};
const signal = new AbortController().signal;
function fixture({ session = activeSession, finalSession = session, authError = null, profileError = null, profile = {id,account_type:"player"}, unverifiable = false, membership = {plan:"premium",status:"active"}, membershipError = null } = {}) {
 let sessions = 0;
 let requests = 0;
 const query = {
  select(fields){ assert.equal(fields,"id,account_type,preferred_basketball_side"); return this; },
  eq(field, value){ assert.equal(field,"id"); assert.equal(value,id); return this; },
  setHeader(name,value){ assert.equal(name,"Authorization"); assert.equal(value,"Bearer first-token"); return this; },
  abortSignal(signal){ assert.ok(signal instanceof AbortSignal); return this; },
  async maybeSingle(){ return { data:profile, error:profileError }; },
 };
 return {
  get requests(){ return requests; },
  auth: {
   async getSession(){ return {data:{session:sessions++ ? finalSession : session},error:authError}; },
   async getUser(token){ assert.equal(token,"first-token");return {data:{user:unverifiable?null:activeSession.user},error:null}; },
  },
  from(table){
   requests++;
   if(table==="profiles")return query;
   assert.equal(table,"membership_entitlements");
   return {...query,select(fields){assert.equal(fields,"plan,status,current_period_end");return this;},
    eq(field,value){assert.equal(field,"user_id");assert.equal(value,id);return this;},
    async maybeSingle(){return {data:membership,error:membershipError};}};
  },
 };
}

test("market separates signed-out and incompatible role from failed access checks", async () => {
 const inactive = fixture({session:null});
 assert.deepEqual(await readMarketAccess(inactive, signal),{kind:"signed-out"});
 assert.equal(inactive.requests,0);
 assert.deepEqual(await readMarketAccess(fixture({profile:{id,account_type:"fan"}}),signal),{kind:"ineligible"});
 assert.deepEqual(await readMarketAccess(fixture(),signal),{kind:"eligible",account:{id,role:"player"}});
 assert.deepEqual(await readMarketAccess(fixture({profile:{id,account_type:"coach"}}),signal),{kind:"eligible",account:{id,role:"recruiter"}});
 for(const membership of [null,{plan:"pro",status:"active"},{plan:"premium",status:"canceled"},{plan:"premium",status:"active",current_period_end:"2020-01-01"}]){
  assert.deepEqual(await readMarketAccess(fixture({membership}),signal),{kind:"premium-required",verifiedOwnerId:id});
 }
 assert.deepEqual(await readMarketAccess(fixture({membershipError:Error()}),signal),{kind:"error"});
 for(const options of [{profileError:Error()},{profile:null},{authError:Error()},{unverifiable:true},{finalSession:{...activeSession,access_token:"another-token"}}]){
   assert.deepEqual(await readMarketAccess(fixture(options),signal),{kind:"error"});
 }
});
test("market access finishes on deadline even if auth fetch ignores abort", async () => {
 const never = {auth:{getSession:()=>new Promise(()=>{})}};
 assert.deepEqual(await readMarketAccess(never,signal,10),{kind:"error"});
});
test("live schedule says empty only after a successful signed-in snapshot", () => {
 const options = {hasSnapshot:false,linkedRoom:false,hasLinkedGame:false,failed:false,loading:false,visibleCount:0};
 assert.equal(liveScheduleView(options),"checking");
 assert.equal(liveScheduleView({...options,failed:true}),"error");
 assert.equal(liveScheduleView({...options,hasSnapshot:true}),"empty");
 assert.equal(liveScheduleView({...options,hasSnapshot:true,failed:true}),"stale");
 assert.equal(liveScheduleView({...options,hasSnapshot:true,visibleCount:3}),"visible");
 assert.equal(liveScheduleView({...options,linkedRoom:true}),"checking");
 assert.equal(liveScheduleView({...options,linkedRoom:true,hasSnapshot:true}),"missing-link");
 assert.equal(liveScheduleView({...options,linkedRoom:true,hasSnapshot:true,failed:true}),"error");
 assert.equal(liveScheduleView({...options,linkedRoom:true,hasSnapshot:true,hasLinkedGame:true,failed:true}),"stale");
});

test("a displayed Premium badge never overrides a denied Market receipt or upsells the same owner", async () => {
 const denied=await readMarketAccess(fixture({membership:null}),signal);
 assert.deepEqual(denied,{kind:"premium-required",verifiedOwnerId:id});
 assert.equal(marketMembershipNeedsReview(denied,{user:{id},tier:"premium"}),true);
 assert.equal(marketMembershipNeedsReview(denied,{user:{id},tier:"pro"}),false);
 assert.equal(marketMembershipNeedsReview(denied,{user:{id:"other"},tier:"premium"}),false);
 assert.equal(marketMembershipNeedsReview(await readMarketAccess(fixture(),signal),{user:{id},tier:"premium"}),false);
});
test("Market refreshes owner-bound access when Membership returns and keeps directory Back history", () => {
 const screen=readFileSync(new URL("../app/player-market.tsx",import.meta.url),"utf8");
 assert.match(screen,/useFocusEffect\(useCallback/);
 assert.match(screen,/live=false;controller\?\.abort\(\)/);
 assert.match(screen,/marketMembershipNeedsReview\(access,verifiedAccount\).*retry=/);
 assert.match(screen,/router\.push\("\/players"\)/);
});

test("market division default reads only the authenticated owner's explicit preference",async()=>{
 const women=await readMarketAccess(fixture({profile:{id,account_type:"player",preferred_basketball_side:"womens"}}),signal);
 assert.deepEqual(women,{kind:"eligible",account:{id,role:"player",division:"womens"}});
 const men=await readMarketAccess(fixture({profile:{id,account_type:"coach",preferred_basketball_side:"mens"}}),signal);
 assert.deepEqual(men,{kind:"eligible",account:{id,role:"recruiter",division:"mens"}});
 for(const preferred_basketball_side of [null,"female","",undefined])assert.deepEqual(await readMarketAccess(fixture({profile:{id,account_type:"player",preferred_basketball_side}}),signal),{kind:"eligible",account:{id,role:"player"}});
 assert.deepEqual(await readMarketAccess(fixture({profile:{id,account_type:"player",preferred_basketball_side:"womens"},membership:{plan:"pro",status:"active"}}),signal),{kind:"premium-required",verifiedOwnerId:id});
});
