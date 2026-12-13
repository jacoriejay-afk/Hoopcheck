import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { passportShareEndpoint } from '../src/native/passportSharing.ts';
for (const origin of ['', 'http://api.test', 'https://user:pass@api.test', 'https://api.test/private', 'https://api.test?q=1', 'https://api.test/#a', 'invalid']) {
  test('reject unsafe origin: '+JSON.stringify(origin), ()=>assert.throws(()=>passportShareEndpoint(origin), /not configured/));
}
test('use explicit HTTPS acceptance origin',()=>assert.equal(passportShareEndpoint(' https://api.test/ '),'https://api.test/api/passport-share'));
const cases = ['valid', 'foreign-origin', 'credentials', 'wrong-path', 'query', 'fragment', 'wrong-expiry', 'redirect', 'foreign-response', 'revoke-redirect', 'missing-origin'];
for (const scenario of cases) test(scenario,()=>{
  const script = `
    import assert from 'node:assert/strict';
    const {createPassportShareLink,revokePassportShareLink}=await import('./src/native/passportSharing.ts');
    const scenario=process.env.CASE;
    const endpoint='https://api.test/api/passport-share';
    const token='A'.repeat(43), tokenId='11111111-1111-4111-8111-111111111111';
    let calls=0;
    const io={request:async(method,body,target)=>{
      calls++; assert.equal(target,endpoint);
      const data={tokenId,token,shareUrl:endpoint+'/public/'+token,expiresAt:new Date(Date.now()+24*3600000).toISOString()};
      if(scenario==='foreign-origin')data.shareUrl='https://evil.test/api/passport-share/public/'+token;
      if(scenario==='credentials')data.shareUrl='https://name@api.test/api/passport-share/public/'+token;
      if(scenario==='wrong-path')data.shareUrl='https://api.test/other/'+token;
      if(scenario==='query')data.shareUrl+='?x=1';
      if(scenario==='fragment')data.shareUrl+='#x';
      if(scenario==='wrong-expiry')data.expiresAt=new Date(Date.now()+720*3600000).toISOString();
      return {ok:true,url:scenario==='foreign-response'?'https://evil.test/':endpoint,redirected:scenario==='redirect'||scenario==='revoke-redirect',json:async()=>method==='DELETE'?{revoked:true}:data};
    }};
    if(scenario==='valid'){assert.equal((await createPassportShareLink(io,24)).shareUrl,endpoint+'/public/'+token);await revokePassportShareLink(io,tokenId);assert.equal(calls,2);}
    else if(scenario==='revoke-redirect')await assert.rejects(revokePassportShareLink(io,tokenId));
    else {await assert.rejects(createPassportShareLink(io,24));if(scenario==='missing-origin')assert.equal(calls,0);}
  `;
  execFileSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',script],{cwd:new URL('..',import.meta.url).pathname,env:{...process.env,CASE:scenario,EXPO_PUBLIC_HOOPCHECK_PASSPORT_SHARE_LINKS_ENABLED:'true',EXPO_PUBLIC_HOOPCHECK_API_URL:scenario==='missing-origin'?'':'https://api.test'},stdio:'pipe'});
});
