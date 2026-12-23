import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {executeMarketRequest} from "../lib/player-market-api.mjs";
const id="00000000-0000-4000-8000-000000000001";
const token="fixture-token";
test("disabled gate does not authenticate or execute",async()=>{
 let calls=0;
 const r=await executeMarketRequest({enabled:false,token,payload:{action:"jobs",position:"",offset:0},authenticate:async()=>{calls++;},execute:async()=>{calls++;}});
 assert.equal(r.status,503);assert.equal(calls,0);
});
test("invalid requests and caller identity injection never reach adapter",async()=>{
 let calls=0;const ctx={enabled:true,token,authenticate:async()=>{calls++;},execute:async()=>{calls++;}};
 assert.equal((await executeMarketRequest({...ctx,token:""})).status,401);
 assert.equal((await executeMarketRequest({...ctx,payload:{action:"apply",jobId:id,shareConsent:true,userId:id}})).status,400);
 assert.equal(calls,0);
});
test("verify same token, enforce role and require genuine success",async()=>{
 let calls=0;const ctx={enabled:true,token,payload:{action:"withdraw",applicationId:id},authenticate:async jwt=>{assert.equal(jwt,token);return {authenticated:true,role:"player"};},execute:async(jwt,op)=>{calls++;assert.equal(jwt,token);assert.deepEqual(op,{action:"withdraw",applicationId:id});return {data:true,error:null};}};
 assert.equal((await executeMarketRequest(ctx)).status,200);
 assert.equal((await executeMarketRequest({...ctx,authenticate:async()=>null})).status,401);
 assert.equal((await executeMarketRequest({...ctx,authenticate:async()=>({authenticated:true,role:"agent"})})).status,403);
 assert.equal(calls,1);
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>({data:false})})).status,409);
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>({error:"secret"})})).status,503);
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>{throw Error("secret");}})).status,503);
});
test("read results require expected response shapes",async()=>{
 const ctx={enabled:true,token,payload:{action:"jobs",position:"",offset:0},authenticate:async()=>({authenticated:true,role:"player"})};
 assert.deepEqual((await executeMarketRequest({...ctx,execute:async()=>({data:[]})})).body,{ok:true,data:[]});
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>({data:null})})).status,503);
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>({data:Array(101).fill({})})})).status,503);
 assert.equal((await executeMarketRequest({...ctx,payload:{action:"my_alert_preferences"},execute:async()=>({data:null})})).status,403);
});

test("server refuses unexpected private fields before any Player Market response reaches a client",async()=>{
 const job={id,team_name:"Fixture",country:"Spain",title:"Guard",position:"PG",description:"Fixture",deadline:"2027-01-01T00:00:00Z", recruiter_username:"recruiter", recruiter_display_name:"Recruiter Name", recruiter_role:"manager"};
 const base={enabled:true,token,payload:{action:"jobs",position:"",offset:0},authenticate:async()=>({authenticated:true,role:"player"})};
 assert.equal((await executeMarketRequest({...base,execute:async()=>({data:[job]})})).status,200);
 for(const value of [{...job,email:"private@example.invalid"},{...job,deadline:"invalid"}]){
  const result=await executeMarketRequest({...base,execute:async()=>({data:[value]})});assert.equal(result.status,503);assert.doesNotMatch(JSON.stringify(result),/private@example/);
 }
 const result=await executeMarketRequest({...base,payload:{action:"my_alert_preferences"},execute:async()=>({data:{enabled:true,position:"PG",country:"Spain",private_note:"hidden"}})});
 assert.equal(result.status,403);assert.doesNotMatch(JSON.stringify(result),/hidden/);
});

test("staged HTTP route preserves caller token, verified session, MFA, adult and fresh role checks before the dispatcher",()=>{
 const source=readFileSync(new URL("../app/api/player-market/route.ts",import.meta.url),"utf8");
 for(const fragment of ['MARKET_DATABASE_ACCEPTED:boolean=true','jwt!==token','client.auth.getUser(jwt)','verifiedMediaSessionState(client,jwt,data.user)','session!=="allowed"','profile.data.is_adult!==true','profile.data.moderation_status!=="normal"','current.owner!==state.initiating.owner','current.role!==state.initiating.role','client.rpc("player_market_execute",{p_operation:operation})'])assert.ok(source.includes(fragment),fragment);
 assert.ok(source.indexOf("const current=await authorize(jwt)")<source.indexOf('client.rpc("player_market_execute"'));
 assert.doesNotMatch(source,/SERVICE_ROLE/);
});

const {MarketBodyError,readMarketRequest,createMarketServerFetch}=await import("../lib/server/player-market-http.mjs");
test("market request bounds actual UTF-8 bytes and rejects invalid metadata or truncated JSON",async()=>{
 const body=JSON.stringify({action:"jobs",position:"",offset:0});
 const req=(parts,headers={})=>({headers:new Headers(headers),body:new ReadableStream({start(c){for(const p of parts)c.enqueue(typeof p==="string"?new TextEncoder().encode(p):p);c.close();}})});
 const signal=new AbortController().signal;
 assert.deepEqual(await readMarketRequest(req([body.slice(0,5),body.slice(5)]),signal),JSON.parse(body));
 for(const length of ["16385","invalid","9007199254740993"])await assert.rejects(readMarketRequest(req([body],{"content-length":length}),signal),MarketBodyError);
 await assert.rejects(readMarketRequest(req(["x".repeat(16384),"x"],{"content-length":"1"}),signal),e=>e.status===413);
 await assert.rejects(readMarketRequest(req([new Uint8Array([0xc0,0xaf])]),signal));
 await assert.rejects(readMarketRequest(req(["{"]),signal));
 await assert.rejects(readMarketRequest(req([body],{"content-encoding":"gzip"}),signal));
 const controller=new AbortController();let entered;const started=new Promise(r=>entered=r);
 const stalled={headers:new Headers(),body:new ReadableStream({pull(){entered();return new Promise(()=>{});}})};
 const pending=readMarketRequest(stalled,controller.signal);await started;controller.abort();await assert.rejects(pending);
});
test("market provider transport restricts origin, redirects, cancellation and actual decoded response bytes",async()=>{
 const origin="https://fixture.supabase.co";let calls=0;
 const controller=new AbortController();
 const fetcher=async(input,init)=>{calls++;assert.equal(init.redirect,"error");assert.equal(init.signal.aborted,false);return new Response("ok");};
 const scoped=createMarketServerFetch(origin,controller.signal,fetcher);
 await assert.rejects(scoped("https://other.example/rest/v1/rpc/test"));assert.equal(calls,0);
 await assert.rejects(scoped(origin+"/rest/v1/rpc/test",{signal:AbortSignal.abort()}));assert.equal(calls,0);
 assert.equal(await (await scoped(origin+"/rest/v1/rpc/test",{method:"POST",redirect:"follow"})).text(),"ok");assert.equal(calls,1);
 const large=createMarketServerFetch(origin,controller.signal,async()=>new Response(new Uint8Array(524289),{headers:{"content-length":"1"}}));
 await assert.rejects((await large(origin+"/rest/v1/rpc/test")).arrayBuffer());
 const declared=createMarketServerFetch(origin,controller.signal,async()=>new Response("x",{headers:{"content-length":"524289"}}));
 await assert.rejects(declared(origin+"/rest/v1/rpc/test"));
 controller.abort();await assert.rejects(scoped(origin+"/rest/v1/rpc/test"));assert.equal(calls,1);
});
test("recruiter publish opt-in succeeds for an authorized recruiter and is denied otherwise",async()=>{
 let calls=0;
 const base={enabled:true,token,authenticate:async jwt=>{assert.equal(jwt,token);return {authenticated:true,role:"coach"};},execute:async (jwt,op)=>{calls++;assert.equal(jwt,token);return {data:null,error:null};}};
 assert.deepEqual((await executeMarketRequest({...base,payload:{action:"set_publish_opt_in",publish:true}})).body,{ok:true,data:null});
 assert.deepEqual((await executeMarketRequest({...base,payload:{action:"set_publish_opt_in",publish:false}})).body,{ok:true,data:null});
 assert.equal(calls,2);
 assert.equal((await executeMarketRequest({...base,authenticate:async()=>null,payload:{action:"set_publish_opt_in",publish:true}})).status,401);
 assert.equal((await executeMarketRequest({...base,authenticate:async()=>({authenticated:true,role:"player"}),payload:{action:"set_publish_opt_in",publish:true}})).status,403);
 assert.equal((await executeMarketRequest({...base,payload:{action:"set_publish_opt_in"}})).status,400);
 assert.equal((await executeMarketRequest({...base,payload:{action:"set_publish_opt_in",publish:"true"}})).status,400);
 assert.equal((await executeMarketRequest({...base,payload:{action:"set_publish_opt_in",publish:true},execute:async()=>{calls++;return {data:null,error:"Unavailable"};}})).status,503);
 assert.equal(calls,3);
});

test("accepted database gate preserves all four web/native entry point guards and the runtime emergency stop",()=>{
 const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const api=read("app/api/player-market/route.ts");
 const gate=read("lib/player-market/player-market-release.ts");
 assert.match(api,/const MARKET_DATABASE_ACCEPTED:boolean=true;/);
 assert.match(api,/const enabled=MARKET_DATABASE_ACCEPTED&&process\.env\.PLAYER_MARKET_ENABLED==="true"&&\(preview\|\|privateQa\?privateQa&&qaMatches\(\):true\);/);
 const deny=api.indexOf('if(!enabled)return deny(503,"Player Market is not available yet.","held");');
 assert.ok(deny>=0&&deny<api.indexOf("const token=request.headers"));
 assert.match(gate,/export const PLAYER_MARKET_NAVIGATION_ACCEPTED:boolean=true;/);
 assert.match(read("lib/player-market-release.ts"),/export \* from "\.\/player-market\/player-market-release"/);
 const web=read("app/player-market/page.tsx");
 const native=read("apps/mobile/app/player-market.tsx");
 for(const [source,pattern] of [
  [web,/if\(!PLAYER_MARKET_NAVIGATION_ACCEPTED\)return[^\n]+Player Market is not available yet\./],
  [native,/if\(!PLAYER_MARKET_NAVIGATION_ACCEPTED\|\|availability==="held"\)return[^\n]+Player Market is not available yet/],
 ]){
  const guard=source.search(pattern), account=source.indexOf("return <MarketAccount/>");
  assert.ok(guard>=0&&account>guard,"Unavailable market must not mount the account panel");
 }
 const lookup=read("components/useWebMarketNavigationReady.ts");
 assert.match(lookup,/setReady\(PLAYER_MARKET_NAVIGATION_ACCEPTED&&webMarketAvailable\(\)\)/);
 const players=read("app/players/page.tsx");
 assert.match(players,/marketAvailable&&signedIn&&marketIdentity!==null&&marketIdentity\.owner===userId&&Boolean\(marketRole\(marketIdentity.role\)\)/);
 assert.match(players,/\{canFindMarket&&<Link/);
 assert.match(read("lib/directory/web-feature-catalog.ts"),/case "market":return marketAvailable&&/);
 for(const surface of ["app/directory/page.tsx","app/search/page.tsx"])assert.match(read(surface),/canDiscover\(access,[^;]+marketAvailable\)/);
 assert.match(read("apps/mobile/app/players.tsx"),/\{PLAYER_MARKET_NAVIGATION_ACCEPTED&&nativeMarketAvailability\(\)==="ready"&&<Button/);
});

test("private Market API can run only on the isolated deployment, not a production or alias URL",async()=>{
 const {playerMarketQaDeployment}=await import("../lib/player-market/player-market-qa.mjs");
 const deployment="hoopcheck-stripe-sandbox-7n4s5bfpr-hoopcheck.vercel.app";
 const requestUrl="https://"+deployment+"/api/player-market";
 const scope={enabled:true,supabaseUrl:"https://vcprqpjkyubzzcjatdpx.supabase.co",deployment,requestUrl};
 assert.equal(playerMarketQaDeployment(scope),true);
 for(const patch of [{enabled:false},{deployment:"hoopcheck.online"},{requestUrl:"https://hoopcheck.online/api/player-market"},{supabaseUrl:"https://ucbdceaieyenljcwlhnj.supabase.co"},{requestUrl:"https://"+deployment+".invalid/api/player-market"}]){
  assert.equal(playerMarketQaDeployment({...scope,...patch}),false);
 }
});

test("division reads reject unexpected private fields and mismatched lanes without changing legacy",async()=>{
 const row={player_id:id,username:"fixture",display_name:"Pro Hooper",position:"PG",years_pro:5,available_from:"2026-12-23",expires_at:"2026-12-24T00:00:00Z"};
 const payload={action:"discover_division",position:"PG",region:"Europe",offset:24,division:"womens"};
 const ctx={enabled:true,token,payload,authenticate:async()=>({authenticated:true,role:"player"})};
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>({data:[{...row,division:"womens"}]})})).status,200);
 for(const candidate of [{...row,division:null},{...row,division:"mens"},{...row,division:"womens",gender:"female"}])assert.equal((await executeMarketRequest({...ctx,execute:async()=>({data:[candidate]})})).status,503);
 assert.equal((await executeMarketRequest({...ctx,payload:{...payload,division:"all"},execute:async()=>({data:[{...row,division:null}]})})).status,200);
 assert.equal((await executeMarketRequest({...ctx,authenticate:async()=>({authenticated:true,role:"fan"}),execute:async()=>({data:[{...row,division:"womens"}]})})).status,403);
 assert.equal((await executeMarketRequest({...ctx,payload:{action:"discover",position:"PG",region:"",offset:0},execute:async()=>({data:[row]})})).status,200);
 assert.match(readFileSync(new URL("../app/api/player-market/route.ts",import.meta.url),"utf8"),/PLAYER_MARKET_DIVISIONS_ENABLED!=="true"/);
});
