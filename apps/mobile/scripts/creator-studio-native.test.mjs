import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {parseCreatorStudio,readCreatorStudio,saveCreatorStudio,validCreatorWebsite,validateCreatorDraft} from "../src/native/creatorStudio.ts";
import {nativeDestination} from "../src/native/deepLinks.ts";
import {rememberDestination,takeDestination} from "../src/native/pendingDestination.ts";

const owner="11111111-1111-4111-8111-111111111111";
const origin="https://hoopcheck.online";
const draft={publicName:"Hoop Stories",country:"United States",category:"media",headline:"Film and stories",description:"Basketball content.",websiteUrl:null,isPublished:false};
const payload={profile:{id:owner,moderation_status:"normal"},creator:{public_name:"Hoop Stories",country:"United States",category:"media",headline:"Film and stories",description:"Basketball content.",website_url:null,is_published:true}};

test("creator studio opens from the website and survives sign-in without query data",()=>{
 const path=nativeDestination("https://hoopcheck.online/creator-studio?token=discard");
 assert.equal(path,"/account/creator-studio");
 rememberDestination(path+"?token=discard");
 assert.equal(takeDestination(),"/account/creator-studio");
 assert.equal(takeDestination(),null);
 assert.equal(nativeDestination("https://elsewhere.test/creator-studio"),"/");
});

test("the native screen uses the existing first-party Expo transport for reads and saves",()=>{
  const source=readFileSync(new URL("../app/account/creator-studio.tsx",import.meta.url),"utf8");
  assert.match(source,/import \{firstPartyJsonFetch\} from "\.\.\/\.\.\/src\/native\/firstPartyJsonFetch";/);
  assert.match(source,/readCreatorStudio\(origin,token,owner,controller\.signal,firstPartyJsonFetch\)/);
  assert.match(source,/saveCreatorStudio\(origin,token,owner,draft,controller\.signal,firstPartyJsonFetch\)/);
});

test("studio reads are owner-bound and strictly parsed",()=>{
  const state=parseCreatorStudio(payload,owner);
  assert.equal(state.profileId,owner);
  assert.equal(state.creator?.publicName,"Hoop Stories");
  assert.equal(state.creator?.isPublished,true);
  assert.throws(()=>parseCreatorStudio(payload,"22222222-2222-4222-8222-222222222222"));
  assert.throws(()=>parseCreatorStudio({profile:{id:owner,moderation_status:"normal"},creator:{...payload.creator,category:"influencer"}},owner));
  assert.throws(()=>parseCreatorStudio({profile:{id:owner},creator:null},owner));
  assert.equal(parseCreatorStudio({profile:{id:owner,moderation_status:"normal"},creator:null},owner).creator,null);
});

test("draft validation mirrors the API limits before any request",async()=>{
  let calls=0;
  const fetcher=async()=>{calls++;throw Error("must not be called");};
  const signal=new AbortController().signal;
  await assert.rejects(()=>saveCreatorStudio(origin,"token",owner,{...draft,isPublished:true,publicName:"x"},signal,fetcher));
  assert.equal(calls,0);
  assert.equal(validCreatorWebsite(""),null);
  assert.equal(validCreatorWebsite(null),null);
  assert.equal(validCreatorWebsite("http://example.com"),false);
  assert.equal(validCreatorWebsite("https://user:pass@example.com"),false);
  assert.equal(validCreatorWebsite("https://example.com"),"https://example.com/");
  assert.equal(validateCreatorDraft(draft).publicName,"Hoop Stories");
  assert.throws(()=>validateCreatorDraft({...draft,headline:"x".repeat(141)}));
  assert.throws(()=>validateCreatorDraft({...draft,category:"influencer"}));
});

test("requests carry only the fixed bearer and reject redirects and non-ok responses",async()=>{
  const seen=[];
  const okFetcher=async(url,init)=>{seen.push({url,init});return {ok:true,redirected:false,url,json:async()=>payload};};
  const signal=new AbortController().signal;
  const state=await readCreatorStudio(origin,"tok.en",owner,signal,okFetcher);
  assert.equal(state.creator?.category,"media");
  assert.equal(seen[0].url,"https://hoopcheck.online/api/network/creator-studio");
  assert.equal(seen[0].init.headers.Authorization,"Bearer tok.en");
  assert.equal(seen[0].init.cache,"no-store");
  assert.equal(seen[0].init.redirect,"error");
  const redirectFetcher=async(url)=>({ok:true,redirected:true,url:"https://evil.example/",json:async()=>payload});
  await assert.rejects(()=>readCreatorStudio(origin,"tok.en",owner,signal,redirectFetcher));
  const failFetcher=async(url)=>({ok:false,redirected:false,url,json:async()=>({})});
  await assert.rejects(()=>readCreatorStudio(origin,"tok.en",owner,signal,failFetcher));
  await assert.rejects(()=>readCreatorStudio("http://hoopcheck.online","tok.en",owner,signal,okFetcher));
  await assert.rejects(()=>readCreatorStudio(origin,"bad token",owner,signal,okFetcher));
});

test("a stalled studio request aborts promptly so the screen can offer Retry",async()=>{
  const controller=new AbortController();
  const read=readCreatorStudio(origin,"token",owner,controller.signal,()=>new Promise(()=>{}));
  controller.abort();
  await assert.rejects(read,/cancelled/);
});

test("saves send the trimmed contract body and require an explicit ok confirmation",async()=>{
  const seen=[];
  const fetcher=async(url,init)=>{seen.push({url,init});return {ok:true,redirected:false,url,json:async()=>({ok:true,publicly_visible:false})};};
  const signal=new AbortController().signal;
  const result=await saveCreatorStudio(origin,"tok.en",owner,{...draft,publicName:"  Hoop Stories  ",isPublished:true},signal,fetcher);
  assert.equal(result.publiclyVisible,false);
  const body=JSON.parse(seen[0].init.body);
  assert.equal(body.public_name,"Hoop Stories");
  assert.equal(body.is_published,true);
  assert.equal(body.website_url,null);
  const vagueFetcher=async(url)=>({ok:true,redirected:false,url,json:async()=>({ok:true})});
  await assert.rejects(()=>saveCreatorStudio(origin,"tok.en",owner,draft,signal,vagueFetcher));
});

test("studio starts with entitled content tools and lazy loads only enabled Reel management",()=>{
  const source=readFileSync(new URL("../app/account/creator-studio.tsx",import.meta.url),"utf8");
  assert.match(source,/canPost=Boolean\(account\.features\.canReadHoopFeed&&account\.features\.canWriteHoopFeed\)/);
  assert.match(source,/pathname:"\/feed",params:\{compose:"1"\}/);
  assert.match(source,/privateCaptureAllowed\("highlight",account\.user\.accountType,Platform\.OS,nativeCameraEnabled,undefined,account\.hasPaidMembership===true\)&&highlightRendererAvailable\(\)/);
  assert.match(source,/nativeReelSubmissionsEnabled&&\(player\|\|\(active&&!offline&&creatorReelOwner===account\.user\.id\)\)/);
  assert.match(source,/lazy\(async.*import\("\.\/reel-submissions"\)/);
  assert.match(source,/rpc\("my_creator_reel_workspace_enabled"\).*setHeader\("Authorization","Bearer "\+session\.access_token\)/);
  assert.match(source,/result\.data===true[^;]*latest\.data\.session\.access_token===session\.access_token[^;]*setPilotReelOwner\(owner\);else setCreatorReelOwner\(owner\)/);
  assert.match(source,/rpc\("my_reel_pilot_enabled"\).*setHeader\("Authorization","Bearer "\+session\.access_token\)/);
  assert.match(source,/active&&!offline&&player&&pilotReelOwner===account\.user\.id/);
  assert.match(source,/canPost&&canUseCamera&&photoStoriesEnabled[\s\S]*?params:\{capture:"1",story:"1"\}/);
  const web=readFileSync(new URL("../../../app/creator-studio/page.tsx",import.meta.url),"utf8");
  assert.match(web,/if\(!legacyPlayer&&reelFlag\)[\s\S]*?rpc\("my_creator_reel_workspace_enabled"\)/);
  assert.match(web,/latest\.data\.session\?\.access_token!==session\.access_token/);
  assert.doesNotMatch(source,/import\s*\{ReelSubmissions\}\s*from/);
  assert.match(source,/class StudioRenderBoundary extends Component/);
});

test("the Studio creator tag reflects confirmed publication, not an unsaved switch",()=>{
  const source=readFileSync(new URL("../app/account/creator-studio.tsx",import.meta.url),"utf8");
  assert.match(source,/setPubliclyVisible\(state\.creator\?\.isPublished===true&&state\.moderationStatus==="normal"\)/);
  assert.match(source,/setPubliclyVisible\(published&&result\.publiclyVisible===true\)/);
  assert.match(source,/active&&ready&&publiclyVisible/);
  assert.match(source,/if\(!value\)setPubliclyVisible\(false\)/);
  assert.match(source,/setReady\(false\);setPubliclyVisible\(false\)/);
});
