import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {parseBadgeCollection,parsePublicBadge,readProfileBadgePayload} from "../src/native/profile-badge-client.ts";

const viewer="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const crosscourt={id:"crosscourt",label:"Crosscourt",description:"A collectible for your role"};
const bucket={eligible:true,catalog:[crosscourt],collected:["crosscourt","former_role"],selected:"crosscourt"};
const session=(id=viewer,access_token="fixture-viewer")=>({data:{session:{user:{id},access_token}},error:null});
const base={origin:"https://app.example.test",viewer,signal:new AbortController().signal,getSession:async()=>session()};

test("only an eligible current-role collectible can appear in the owner's case",()=>{
  assert.deepEqual(parseBadgeCollection(bucket),{...bucket,collected:["crosscourt"]});
  assert.deepEqual(parseBadgeCollection({...bucket,eligible:false}),{eligible:false,catalog:[],collected:[],selected:null});
  assert.throws(()=>parseBadgeCollection({...bucket,selected:"former_role"}));
  assert.throws(()=>parseBadgeCollection({...bucket,collected:[],selected:"crosscourt"}));
  assert.throws(()=>parseBadgeCollection({...bucket,catalog:[crosscourt,crosscourt]}));
  assert.throws(()=>parseBadgeCollection({...bucket,collected:["invalid badge,"]}));
});
test("a public render uses only the single approved display projection, never collected badges",()=>{
  assert.deepEqual(parsePublicBadge({selected:crosscourt,collected:[crosscourt]}),crosscourt);
  assert.equal(parsePublicBadge({selected:null}),null);
  assert.throws(()=>parsePublicBadge({selected:{id:"forged",label:"",description:""}}));
});
test("public badge reads and explicit owner actions are pinned to exact HTTPS and the current owner",async()=>{
  const requests=[];
  const fetcher=async(url,init)=>{
    requests.push([url,init.method,init.headers,init.body]);
    return Response.json(init.method==="GET"?{selected:crosscourt}:bucket);
  };
  assert.deepEqual(parsePublicBadge(await readProfileBadgePayload({...base,request:{scope:"public",profileId:other},fetcher})),crosscourt);
  assert.deepEqual(requests[0],[`https://app.example.test/api/profile/badges?profileId=${other}`,"GET",{Authorization:"Bearer fixture-viewer"},undefined]);
  for(const action of [{action:"collect",badgeId:"crosscourt"},{action:"select",badgeId:"crosscourt"},{action:"select",badgeId:null}]){
    await readProfileBadgePayload({...base,request:{scope:"owner",action},fetcher});
    assert.deepEqual(JSON.parse(requests.at(-1)[3]),action);
  }
});
test("no fallback or stale receipt after blocked origin, account change, or abort",async()=>{
  let called=0;const fetcher=async()=>{called++;return Response.json(bucket);};
  for(const origin of [undefined,"http://example.test","https://user@example.test","https://example.test/wrong"]){
    await assert.rejects(readProfileBadgePayload({...base,origin,request:{scope:"owner"},fetcher}));
  }
  await assert.rejects(readProfileBadgePayload({...base,request:{scope:"owner"},getSession:async()=>session(other),fetcher}));
  assert.equal(called,0);
  let reads=0;
  await assert.rejects(readProfileBadgePayload({...base,request:{scope:"owner"},getSession:async()=>session(reads++?other:viewer),fetcher}));
  assert.equal(called,1);
  const abort=new AbortController();
  const inflight=readProfileBadgePayload({...base,signal:abort.signal,request:{scope:"owner"},fetcher:()=>new Promise(()=>{})});
  abort.abort();
  await assert.rejects(inflight);
});
test("mobile profile keeps Founder separate and gates Premium displays to the correct view",()=>{
  const account=readFileSync(new URL("../app/account.tsx",import.meta.url),"utf8");
  const player=readFileSync(new URL("../app/players/[id].tsx",import.meta.url),"utf8");
  const ui=readFileSync(new URL("../components/PremiumProfileBadges.tsx",import.meta.url),"utf8");
  assert.match(account,/<FoundingMemberBadge /);
  assert.match(account,/account.tier==="premium"&&account.hasPaidMembership===true\?<PremiumBadgeCase/);
  assert.match(player,/player.id===id&&viewerId\?<PublicPremiumProfileBadge/);
  assert.match(ui,/if\(slot.current===ctl&&!ctl.signal.aborted\)setState/);
  assert.match(ui,/request\(\{action:"select",badgeId:null\}\)/);
});
