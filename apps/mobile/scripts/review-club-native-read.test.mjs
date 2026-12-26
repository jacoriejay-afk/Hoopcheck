import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createAppleReviewContext, REVIEW_SUPABASE_ORIGIN, PRODUCTION_SUPABASE_ORIGIN, reviewClubNavigation } from "../../../lib/auth/apple-review-context.ts";
import { requestNativeAccount } from "../src/native/accountClient.ts";
import { readReviewAccess, reviewClubTransport } from "../src/native/reviewAccess.ts";
const now=Date.now(),api="https://review.example.com",owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",session="33333333-3333-4333-8333-333333333333",target="44444444-4444-4444-8444-444444444444";
const context=createAppleReviewContext({enabled:true,database:REVIEW_SUPABASE_ORIGIN,api,approvedApi:api});
const jwt=(over={})=>"fixture."+Buffer.from(JSON.stringify({iss:context.issuer,sub:owner,session_id:session,aud:"authenticated",role:"authenticated",is_anonymous:false,aal:"aal1",iat:Math.floor(now/1000)-1,exp:Math.floor(now/1000)+3600,...over})).toString("base64url")+".fixture";
const payload={user:{id:owner,accountType:"player"},entitlements:{tier:"free",hasPaidMembership:false,canReadHoopFeed:false,canWriteHoopFeed:false,canUseLiveGameHub:false,canUseLiveGameChat:false,canSwitchBasketballSide:false,canUseFanGroups:false},reviewClub:{entityType:"womens-team",entityId:target,entityName:"Synthetic women club",owner,session,expiresAt:now+300000}};
const response=(url,data=payload)=>({ok:true,status:200,url,redirected:false,json:async()=>data});
const bootstrap=(origin=api,token=jwt(),data=payload,review=context)=>requestNativeAccount(origin,token,undefined,async(url)=>response(url,data),undefined,undefined,undefined,review);
test("actual bootstrap binds exact server scope only to isolated owner/session response",async()=>{
 const result=await bootstrap();assert.equal(result.reviewClub.entityId,target);assert.ok(Object.isFrozen(result.reviewClub));assert.equal(result.reviewClub.api,api);
 const ordinary=await bootstrap("https://hoopcheck.online",jwt(),payload,null);assert.equal(ordinary.reviewClub,undefined);
 for(const patch of [{owner:other},{session:other},{entityType:"team"},{expiresAt:now-1},{expiresAt:now+7200000}])await assert.rejects(()=>bootstrap(api,jwt(),{...payload,reviewClub:{...payload.reviewClub,...patch}}));
 await assert.rejects(()=>bootstrap("https://hoopcheck.online"));await assert.rejects(()=>bootstrap(api,jwt({iss:PRODUCTION_SUPABASE_ORIGIN+"/auth/v1"})));
 await assert.rejects(()=>requestNativeAccount(api,jwt(),undefined,async()=>response("",payload),undefined,undefined,undefined,context));
});
test("existing Reviews read has only the exact isolated approved GET transport",async()=>{
 const scope=(await bootstrap()).reviewClub,token=jwt();let calls=[];
 const request=async(url,init)=>{calls.push([url,init]);return response(url,{canReadFull:true,canWrite:false,reviews:[]})};
 const transport=reviewClubTransport(context,scope,token,target,request);
 const result=await readReviewAccess(api,token,target,undefined,transport);
 assert.equal(result.canWrite,false);assert.equal(calls.length,1);assert.equal(calls[0][0],api+"/api/review-access?entityType=womens-team&entityId="+target);assert.equal(calls[0][1].method,"GET");
 for(const [url,init] of [[calls[0][0]+"&entityId="+other,calls[0][1]],[calls[0][0],{...calls[0][1],method:"POST"}],[calls[0][0],{...calls[0][1],body:"{}"}],[calls[0][0],{...calls[0][1],headers:{Authorization:"Bearer "+jwt({session_id:other})}}]])await assert.rejects(()=>transport(url,init));
 await assert.rejects(()=>readReviewAccess(api,token,other,undefined,transport));await assert.rejects(()=>readReviewAccess("https://hoopcheck.online",token,target,undefined,transport));assert.equal(calls.length,1);
 await assert.rejects(()=>readReviewAccess(api,token,target,undefined,reviewClubTransport(context,scope,jwt({session_id:other}),target,request)));
 await assert.rejects(()=>readReviewAccess(api,token,target,undefined,reviewClubTransport(context,scope,token,target,async()=>response("",{}))));
});
test("source uses signed bootstrap scope at the women's screen; generic adapter remains held",()=>{
 const src=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 assert.match(src("../../../app/api/mobile/bootstrap/route.ts"),/reviewClub = \{entityType:clubScope.entityType,entityId:clubScope.entityId,entityName:clubScope.entityName,owner:reviewAnchor.owner/);
 assert.match(src("../src/native/useNativeAccount.ts"),/originFailure = reason; \}, runtime.review\)/);
 assert.match(src("../app/womens/[id].tsx"),/reviewClubJsonFetch\(review,scope,token,id\)/);
 assert.match(src("../src/native/firstPartyJsonFetch.ts"),/requireNativeCapability\(nativeEnvironment\(\),"first-party-api"\)/);
});

test("existing membership navigation and Reviews tab stay exact, with no directory read",async()=>{
 const scope=(await bootstrap()).reviewClub;
 assert.deepEqual(reviewClubNavigation(context,scope,jwt()),{pathname:"/womens/[id]",params:{id:target,tab:"reviews"}});
 assert.throws(()=>reviewClubNavigation(context,scope,jwt({session_id:other})));
 assert.throws(()=>reviewClubNavigation(context,scope,jwt(),scope.expiresAt+1));
 assert.equal(scope.entityName,"Synthetic women club");
 await assert.rejects(()=>bootstrap(api,jwt(),{...payload,user:{...payload.user,accountType:"fan"}}));
 const src=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 assert.match(src("../app/membership.tsx"),/router.push\(reviewClubNavigation\(reviewContext,reviewClub,data.session.access_token\)\)/);
 assert.match(src("../app/womens/[id].tsx"),/useDirectoryTeamDetail\(true,reviewContext\?undefined:id,refresh,focused\)/);
 assert.match(src("../app/womens/[id].tsx"),/if\(reviewContext\)return[\s\S]*?scopedRoute&&reviewScope/);
});
