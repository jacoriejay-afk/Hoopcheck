import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readProtectedOriginPin,requireExactApprovedOrigin} from './origin-pin.mjs';
const env='/environments/hoopcheck-app-review-isolated',id='32702899597',origin='https://isolated-review-unit-fixture.vercel.app',digest='a'.repeat(64);
const row={originReviewed:true,apiOrigin:origin,originApprovalSha256:digest};
const fakeGet=async path=>{
 const name=path.split('/').at(-1);
 assert.equal(path,env+'/variables/'+name);
 return {name,value:name.endsWith('SHA256')?digest:origin};
};
test('exact environment and independently approved ledger pin match; arbitrary or drifted origins cannot issue a lease',async()=>{
 const pin=await readProtectedOriginPin(fakeGet,env,id);
 assert.equal(requireExactApprovedOrigin(row,pin),origin);
 for(const r of [{...row,apiOrigin:'https://unapproved-origin.vercel.app'},{...row,originApprovalSha256:'b'.repeat(64)},{...row,originReviewed:false},{...row,apiOrigin:'https://hoopcheck.online'}])assert.throws(()=>requireExactApprovedOrigin(r,pin));
 assert.throws(()=>requireExactApprovedOrigin(row,undefined));
 assert.throws(()=>requireExactApprovedOrigin(row,{...pin,environmentId:'1'}));
 assert.throws(()=>requireExactApprovedOrigin({...row,apiOrigin:'https://hoopcheck.online'},{...pin,origin:'https://hoopcheck.online'}));
 assert.throws(()=>requireExactApprovedOrigin(row,{...pin,origin:origin+'/'}));
 await assert.rejects(readProtectedOriginPin(fakeGet,'/actions/variables',id));
 await assert.rejects(readProtectedOriginPin(fakeGet,env,'1'));
 await assert.rejects(readProtectedOriginPin(async()=>({name:'wrong',value:origin}),env,id));
 await assert.rejects(readProtectedOriginPin(async path=>{const v=await fakeGet(path);return v.name.endsWith('SHA256')?{...v,value:''}:v;},env,id));
});
