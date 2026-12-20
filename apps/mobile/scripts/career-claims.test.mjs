import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {careerRequestUrl,requestCareer,careerTimeline} from "../src/native/careerClaims.ts";
const source=readFileSync(new URL("../src/native/careerClaims.ts",import.meta.url),"utf8");
test("career endpoint is confined to HTTPS origin and fixed path",()=>{
 assert.equal(careerRequestUrl("https://hoopcheck.online","claims"),"https://hoopcheck.online/api/career/claims");
 for(const origin of ["http://hoopcheck.online","https://a:b@hoopcheck.online","https://hoopcheck.online/path","https://hoopcheck.online/?q=1","https://hoopcheck.online/#hash"])assert.throws(()=>careerRequestUrl(origin,"claims"));
});
test("private claim requests use bearer and pending-only payload",async()=>{
 let call;
 const request=async(url,opts)=>{call={url,opts};return {ok:true,status:201,redirected:false,url,json:async()=>({id:"claim",kind:"claim",status:"pending"})};};
 const body={kind:"claim",id:"club",source:"teams",season:"2023-24"};
 assert.equal((await requestCareer("https://hoopcheck.online","fixture","claims",{body},request)).status,"pending");
 assert.equal(call.opts.headers.Authorization,"Bearer fixture");
 assert.equal(call.opts.cache,"no-store");
 assert.equal(call.opts.redirect,"error");
 assert.deepEqual(JSON.parse(call.opts.body),body);
 await assert.rejects(()=>requestCareer("https://hoopcheck.online","","claims",{},request));
 await assert.rejects(()=>requestCareer("https://hoopcheck.online","fixture","claims",{},async()=>new Response(null,{status:409})),/already exists/);
});
test("native intake is gated and checks session ownership",()=>{
 const screen=readFileSync(new URL("../app/account/career-history.tsx",import.meta.url),"utf8");
 const account=readFileSync(new URL("../app/account.tsx",import.meta.url),"utf8");
 assert.match(source,/EXPO_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED==="true"/);
 assert.match(screen,/session\?\.user\.id!==userId/);
 assert.match(screen,/after\.data\.session\?\.user\.id!==userId/);
 assert.match(screen,/if\(lock\.current\)return/);
 assert.match(screen,/reviews are not unlocked/);
 assert.match(account,/title="Manage Career Passport"[^\n]+router\.push\("\/account\/career-history"\)/);
 assert.match(screen,/account\?\.user\.accountType!=="player"\?<Text[^\n]*:nativeCareerClaimsEnabled\?<Intake key=\{account\.user\.id\} userId=\{account\.user\.id\} [^>]+\/>:<ScrollView[^\n]*<CurrentCareerPassport key=\{account\.user\.id\} owner=\{account\.user\.id\} setup=\{setup\}/);
 assert.match(screen,/Past-team claims are unavailable in this build\./);
});

test("account identity changes permanently hide the private intake and reject further actions on that mount",()=>{
 const screen=readFileSync(new URL("../app/account/career-history.tsx",import.meta.url),"utf8");
 assert.match(screen,/session\?\.user\.id!==userId\)\{active\.current=false;version\.current\+\+;setSessionInvalidated\(true\)/);
 assert.match(screen,/setName\(""\);setSeason\(""\);setCountry\(""\)/);
 assert.match(screen,/if\(sessionInvalidated\)return <Text/);
 assert.match(screen,/if\(!active\.current\)return;lock\.current=true/);
});

test("private career timeline uses exact historical labels, orders seasons, and keeps status independent",()=>{
 const old={id:"old",team_id:"team",womens_team_id:null,season_start_year:2021,season_end_year:2022,verification_status:"verified"};
 const recent={id:"recent",team_id:null,womens_team_id:"club",season_start_year:2023,season_end_year:2024,verification_status:"pending",historicalClub:{name:"Old club name",league:"Former league",division:"2",country:"Portugal"}};
 const rows=[old,recent];
 assert.deepEqual(careerTimeline(rows),[
  {id:"recent",name:"Old club name",detail:"2023–2024 · Women’s · Former league · 2 · Portugal",status:"Pending verification"},
  {id:"old",name:"Historical club name unavailable",detail:"2021–2022 · Men’s",status:"Verified"}
 ]);
 assert.equal(rows[0].id,"old");
 assert.equal(careerTimeline([{...old,verification_status:"revoked"}])[0].status,"Verification revoked");
 assert.equal(careerTimeline([{...recent,verification_status:"unknown"}])[0].status,"Verification status unavailable");
});

test("career claims reject redirected responses, invalid bearers and canceled bodies",async()=>{
 const origin="https://hoopcheck.online",endpoint=careerRequestUrl(origin,"claims");
 for(const response of [{ok:true,redirected:true,url:endpoint},{ok:true,redirected:false,url:"https://other.example/api/career/claims"},{ok:true,redirected:false,url:""}])await assert.rejects(requestCareer(origin,"fixture","claims",{},async()=>response));
 for(const token of ["bad token","x".repeat(16385)])await assert.rejects(requestCareer(origin,token,"claims",{},async()=>{throw Error("unexpected request");}),/Sign in/);
 const controller=new AbortController();await assert.rejects(requestCareer(origin,"fixture","claims",{signal:controller.signal},async()=>({ok:true,redirected:false,url:endpoint,json:async()=>{controller.abort();return {};}})));
 assert.throws(()=>careerRequestUrl("https://hoopcheck.online:8443","claims"));
 const screen=readFileSync(new URL("../app/account/career-history.tsx",import.meta.url),"utf8");assert.match(screen,/after\.data\.session\.access_token!==session\.access_token/);
});

test("career transport rejects malformed successful responses before UI rendering or claim acknowledgement",async()=>{
 const origin="https://hoopcheck.online";
 const reply=value=>async(url)=>({ok:true,status:200,redirected:false,url,json:async()=>value});
 for(const body of [{},{claims:null,missingClubs:[],hasMore:false},{claims:[null],missingClubs:[],hasMore:false},{claims:[],missingClubs:[],hasMore:"false"}]){
  await assert.rejects(requestCareer(origin,"fixture","claims",{},reply(body)),/unexpected response/);
 }
 const history={claims:[],missingClubs:[],hasMore:false};
 assert.deepEqual(await requestCareer(origin,"fixture","claims",{},reply(history)),history);
 const row={id:"snapshot",team_id:"club",womens_team_id:null,historical_name:"Club",historical_league:"League",historical_division:null,historical_country:"Portugal",club_state:"active"};
 const search={results:[row],hasMore:false};
 assert.deepEqual(await requestCareer(origin,"fixture","historical-clubs",{},reply(search)),search);
 await assert.rejects(requestCareer(origin,"fixture","historical-clubs",{},reply({results:[{...row,womens_team_id:"other"}],hasMore:false})),/unexpected response/);
 const options={body:{kind:"claim",id:"club",source:"teams",season:"2023-24"}};
 for(const value of [{},{id:"claim",kind:"claim",status:"verified"},{id:"claim",kind:"missing_club",status:"pending"}]){
  await assert.rejects(requestCareer(origin,"fixture","claims",options,reply(value)),/unexpected response/);
 }
});


test("career transport and JSON parsing settle on cancellation without retrying an uncertain claim", {timeout:2000}, async()=>{
 const origin="https://hoopcheck.online";
 for(const stage of ["fetch","json"]){
  const controller=new AbortController();let entered,release,calls=0,parses=0;
  const started=new Promise(resolve=>{entered=resolve;});
  const stall=()=>{entered();return new Promise(resolve=>{release=resolve;});};
  const response=url=>({ok:true,status:201,redirected:false,url,json:()=>{parses++;return stage==="json"?stall():Promise.resolve({id:"claim",kind:"claim",status:"pending"});}});
  const pending=requestCareer(origin,"fixture","claims",{body:{kind:"claim"},signal:controller.signal},async url=>{calls++;return stage==="fetch"?stall():response(url);});
  await started;controller.abort();await assert.rejects(pending,/Reload saved claims/);
  release(stage==="fetch"?response(careerRequestUrl(origin,"claims")):{id:"claim",kind:"claim",status:"pending"});
  await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);assert.equal(parses,stage==="json"?1:0);
 }
});
test("career cancellation before the queued transport starts prevents a write",async()=>{
 const controller=new AbortController();let calls=0;
 const pending=requestCareer("https://hoopcheck.online","fixture","claims",{body:{kind:"claim"},signal:controller.signal},async()=>{calls++;throw Error("unexpected write");});
 controller.abort();await assert.rejects(pending,/Reload saved claims/);assert.equal(calls,0);
});
test("career screen bounds both auth checks and cancels on unmount or account change",()=>{
 const screen=readFileSync(new URL("../app/account/career-history.tsx",import.meta.url),"utf8");
 assert.equal((screen.match(/await awaitAbortable\(\(\)=>supabase\.auth\.getSession\(\)/g)||[]).length,2);
 assert.match(screen,/setSessionInvalidated\(true\);cancelRequests\(\)/);assert.match(screen,/cancelRequests\(\);subscription\.unsubscribe\(\)/);
});

import {validCareerReply,verifiedCareerPassport} from "../src/native/careerClaims.ts";
test("current directory labels are pending-only and never verified passport evidence",()=>{
 const club={id:"club",name:"Current Club",country:"Example",league_name:null,source:"teams"};
 assert.equal(validCareerReply({results:[],hasMore:false,directoryResults:[club]},"historical-clubs"),true);
 assert.equal(validCareerReply({results:[],hasMore:false,directoryResults:[{...club,source:"profiles"}]},"historical-clubs"),false);
 const row={id:"claim",team_id:"club",womens_team_id:null,season_start_year:2023,season_end_year:2024,verification_status:"pending",historicalClub:null,currentDirectoryClub:{name:"Current Club"}};
 assert.equal(validCareerReply({claims:[row],missingClubs:[],hasMore:false},"claims"),true);
 assert.match(careerTimeline([row])[0].name,/season unverified/);
 assert.equal(verifiedCareerPassport([row],false).clubs,0);
 assert.equal(validCareerReply({claims:[{...row,verification_status:"verified"}],missingClubs:[],hasMore:false},"claims"),false);
});
