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
 for(const path of ["../app/womens/[id].tsx","../app/coaches/[id].tsx","../components/NativeWatchButton.tsx","../app/account/watchlist.tsx","../app/account/verification.tsx","../components/CuratedReels.tsx","../app/account/career-history.tsx"]) {
  const s=read(path);assert.match(s,/import \{ firstPartyJsonFetch \}/);
  assert.match(s,/(?:readReviewAccess|requestWatchlist|checkVerificationStatus|readNativeReelCatalog|requestCareer<T>)\([^\n]*firstPartyJsonFetch/);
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
