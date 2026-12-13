import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {readReviewAccess} from '../src/native/reviewAccess.ts';
import {requestWatchlist} from '../src/native/watchlistClient.ts';
import {checkVerificationStatus} from '../src/native/verificationEntry.ts';
import {requestCareer} from '../src/native/careerClaims.ts';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('all reproduced native routes explicitly use the verified Expo transport',()=>{
 const source=read('../src/native/firstPartyJsonFetch.ts');
 assert.match(source,/import \{ fetch as expoFetch \} from "expo\/fetch"/);
 assert.match(source,/redirect: "error"/);
 assert.match(source,/credentials: "omit"/);
 assert.match(source,/"Cache-Control": "no-store"/);
 for(const path of ["../app/womens/[id].tsx","../app/coaches/[id].tsx","../components/NativeWatchButton.tsx","../app/account/watchlist.tsx","../app/account/verification.tsx","../components/CuratedReels.tsx","../app/account/career-history.tsx","../components/TeamTrustIndex.tsx"]) {
  const s=read(path);assert.match(s,/import \{ firstPartyJsonFetch \}/);
  assert.match(s,/(?:readReviewAccess|requestWatchlist|requestProfileWatchlist|checkVerificationStatus|readNativeReelCatalog|requestCareer<T>|readTrustIndex)\([^\n]*firstPartyJsonFetch/);
 }
});
test('corrected transport must not make query mismatches or redirects acceptable',async()=>{
 const origin='https://hoopcheck.online',id='11111111-1111-4111-8111-111111111111';
 const ctrl=new AbortController();
 const fixtures=[
  [readReviewAccess,[origin,'fixture',id,ctrl.signal],{canReadFull:false,canWrite:false,reviews:[]}],
  [requestWatchlist,[origin,'fixture',{kind:'read'},ctrl.signal],{entries:[]}],
  [checkVerificationStatus,['fixture',ctrl.signal],{status:'not_started',verified:false}],
  [requestCareer,[origin,'fixture','claims',{signal:ctrl.signal}],{claims:[],missingClubs:[],hasMore:false}]
 ];
 for(const [client,args,body] of fixtures){
  for(const mode of ['exact','query-mismatch','redirected']){
   const invoke=client(...args,async(url,init)=>{
    assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
    const response=Response.json(body);
    Object.defineProperties(response,{url:{value:mode==='query-mismatch'?url+(url.includes('?')?'&':'?')+'unexpected=1':url},redirected:{value:mode==='redirected'}});
    return response;
   });
   if(mode==='exact')await invoke;else await assert.rejects(invoke);
  }
 }
});

test('remaining JSON POST callers explicitly select redirect-blocking native transport',()=>{
 const calls=[
  ['../components/AccountExportJobs.tsx','requestDurableExport'],
  ['../components/PrivateVideoCapture.tsx','requestVerificationUpload'],
  ['../components/FeedMedia.tsx','authorizedFeedMedia'],
  ['../components/FeedSharePanel.tsx','sendFeedShare']
 ];
 for(const [path,name] of calls){
  const s=read(path);
  assert.match(s,/import\s*\{[^}]*\bfirstPartyJsonFetch\b[^}]*\}\s*from ["'][^"']*\/firstPartyJsonFetch["']/);
  assert.match(s,new RegExp(name+'\\([^\\n]*firstPartyJsonFetch'));
 }
 const market=read('../src/native/playerMarketTransport.ts');
 assert.match(market,/import \{ fetch as expoFetch \} from "expo\/fetch"/);
 assert.match(market,/platform:"native",apiOrigin:process\.env\.EXPO_PUBLIC_HOOPCHECK_API_URL,fetcher:\(url,init\)=>expoFetch\(url,\{\.\.\.init,credentials:"omit",redirect:"error",headers:\{\.\.\.init.headers,"Cache-Control":"no-store"\}\}\)/);
 assert.match(market,/MARKET_CLIENT_ACCEPTED:boolean=false/);
});
test('export and feed JSON contracts reject reported redirects without accepting protected results',async()=>{
 const {requestDurableExport}=await import('../src/native/accountExport.ts');
 const {authorizedFeedMedia,sendFeedShare}=await import('../src/native/feedClient.ts');
 const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
 const origin='https://hoopcheck.online',signal=new AbortController().signal;
 for(const run of [
  request=>requestDurableExport(origin,'fixture','status',id,0,signal,request),
  request=>authorizedFeedMedia(origin,'https://fixture.supabase.co','fixture',id,'protected/path',signal,request),
  request=>sendFeedShare(origin,'fixture',id,other,signal,request)
 ]){
  let requests=0;
  await assert.rejects(run(async(url,init)=>{
   requests++;assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
   return {ok:true,status:200,url,redirected:true,json:async()=>({ok:true})};
  }));
  assert.equal(requests,1);
 }
});

test('all text-only Feed mutations select the verified multipart transport',()=>{
 const adapter=read('../src/native/firstPartyJsonFetch.ts');
 assert.match(adapter,/export const firstPartyTextFormFetch: NativeTextFormFetch/);
 assert.match(adapter,/response\.redirected \|\| response\.url !== url/);
 const screen=read('../app/feed.tsx'),poll=read('../components/FeedPoll.tsx');
 for(const name of ['publishFeedPoll','moderateFeedText','feedAction']){
  const calls=screen.split('\n').filter(line=>line.includes(name+'('));
  assert.ok(calls.length>0);
  assert.ok(calls.every(line=>line.includes('firstPartyTextFormFetch')));
 }
 assert.match(poll,/feedAction\([^\n]*firstPartyTextFormFetch/);
 assert.match(read('../components/FeedSharePanel.tsx'),/repostFeedPost\([^\n]*firstPartyTextFormFetch/);
 assert.doesNotMatch(read('../src/native/mediaClient.ts'),/firstPartyTextFormFetch/);
});
test('text posts, polls, votes and bookmarks reject mismatched response URLs and redirects',async()=>{
 const {moderateFeedText,publishFeedPoll,feedAction}=await import('../src/native/feedClient.ts');
 const origin='https://api.test',id='11111111-1111-4111-8111-111111111111';
 for(const run of [
  request=>moderateFeedText(origin,'fixture','post','Hello',undefined,request),
  request=>publishFeedPoll(origin,'fixture','Question',['One','Two'],request),
  request=>feedAction(origin,'fixture','vote',id,0,request),
  request=>feedAction(origin,'fixture','bookmark',id,true,request)
 ]){
  for(const mode of ['exact','redirected','mismatch']){
   let calls=0,reads=0;
   const result=run(async(url,init)=>{
    calls++;assert.equal(init.redirect,'error');assert.ok(init.body instanceof FormData);
    return {ok:true,status:200,redirected:mode==='redirected',url:mode==='mismatch'?url+'?unexpected=1':url,json:async()=>{reads++;return {allowed:true}}};
   });
   if(mode==='exact'){await result;assert.equal(reads,1)}
   else{await assert.rejects(result);assert.equal(reads,0)}
   assert.equal(calls,1);
  }
 }
});

test('Feed photo and Story publishing explicitly use verified Expo File transport',()=>{
 const adapter=read('../src/native/firstPartyJsonFetch.ts');
 assert.match(adapter,/export const firstPartyMediaFetch: NativeMediaFetch/);
 assert.match(adapter,/response\.redirected \|\| response\.url !== target/);
 const selection=read('../src/native/mediaSelection.ts');
 const helper=selection.slice(selection.indexOf('export async function expoPhotoBody'),selection.indexOf('export async function uploadVideoFile'));
 assert.match(helper,/new File\(photo.uri\)/);
 assert.match(helper,/file.size !== photo.size \|\| file.type !== photo.type/);
 assert.match(helper,/return file;/);
 assert.doesNotMatch(helper,/\.copy\(|\.bytes\(|\.base64\(/);
 assert.match(read('../components/MediaPostComposer.tsx'),/photoBody: expoPhotoBody, request: firstPartyMediaFetch/);
 assert.match(read('../components/PhotoStories.tsx'),/publishPhotoStory\([^\n]*expoPhotoBody,firstPartyMediaFetch/);
});

test('redirect or unexpected media response origin never confirms publication or reads protected response bodies',async()=>{
 const {publishMediaPost,PublicationUnconfirmed}=await import('../src/native/mediaClient.ts');
 const {publishPhotoStory}=await import('../src/native/photoStories.ts');
 const origin='https://api.test',owner='11111111-1111-4111-8111-111111111111';
 const photo={uri:'file:///fixture.jpg',name:'photo.jpg',size:4,type:'image/jpeg',width:1,height:1};
 const body=async()=>new Blob(['data'],{type:'image/jpeg'});
 for(const mode of ['redirected','mismatch']){
  let reads=0,calls=0;
  const request=async(url,init)=>{calls++;assert.equal(init.redirect,'error');return {ok:true,status:200,url:mode==='mismatch'?String(url)+'?unexpected=1':String(url),redirected:mode==='redirected',json:async()=>{reads++;return {allowed:true,story_expires_at:new Date(Date.now()+86400000).toISOString()}}}};
  await assert.rejects(publishMediaPost(origin,'https://fixture.supabase.co',owner,'fixture','Caption',[photo],null,new AbortController().signal,{photoBody:body,uploadVideo:async()=>{throw Error('Unexpected video upload')},request}),PublicationUnconfirmed);
  await assert.rejects(publishPhotoStory(origin,owner,'fixture','Caption',photo,new AbortController().signal,body,request),PublicationUnconfirmed);
  assert.equal(reads,0);assert.equal(calls,2);
 }
});

test('profile photo editor selects verified Expo File and media transport',()=>{
 const screen=read('../components/ProfilePhotoEditor.tsx');
 assert.match(screen,/saveOwnAvatar\([^\n]*expoPhotoBody, firstPartyMediaFetch\)/);
 const client=read('../src/native/avatarClient.ts');
 assert.match(client,/request: NativeMediaFetch = fetch/);
 assert.match(client,/upload\.redirected/);assert.match(client,/response\.redirected/);
});


test('legacy club group text mutations use explicit verified transport without changing scoped group membership or publication',()=>{
 for(const path of ['../components/GroupComments.tsx','../app/team-hub/groups/[teamId].tsx']){
  const screen=read(path);
  assert.match(screen,/clubGroupAction\([^\n]*firstPartyTextFormFetch\)/);
 }
 const client=read('../src/native/clubGroups.ts');
 assert.match(client,/request: NativeTextFormFetch = fetch/);
 assert.match(client,/response.redirected/);
 assert.match(client,/timer.signal.aborted/);
});
