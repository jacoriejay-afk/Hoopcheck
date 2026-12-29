import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
function compile(path, imports=()=>{throw Error('Unexpected dependency');}) {
 const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const out={exports:{}};new Function('require','exports','module',code)(imports,out.exports,out);return out.exports;
}
const catalog=compile('../../../lib/billing/apple-products.ts'), membership=compile('../../../lib/billing/membership.ts'), deadlines=compile('../src/native/readDeadline.ts');
const reviewContext=compile('../../../lib/auth/apple-review-context.ts');
const cohortClient=compile('../src/native/reviewCohortClient.ts',name=>{assert.equal(name,'../../../../lib/auth/apple-review-context.ts');return reviewContext});
const {createStoreKitClient,storeProducts,storeRequest,reviewStoreRequest}=compile('../src/native/storekitClient.ts',name=>({'../../../../lib/billing/apple-products':catalog,'../../../../lib/billing/membership':membership,'./readDeadline':deadlines,'./reviewCohortClient':cohortClient,'../../../../lib/auth/apple-review-context':reviewContext}[name]??(()=>{throw Error(name);})()));
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const signed='a'.repeat(40)+'.'+'b'.repeat(40)+'.'+'c'.repeat(80);
const products=catalog.APPLE_PRODUCTS.map(p=>({id:p.id,title:p.plan,displayPrice:'$'+(p.usdMinor/100).toFixed(2),price:(p.usdMinor/100).toString(),currency:'USD',groupID:'8000',months:p.months,trialDays:0,appleIntroEligible:false}));
const transaction=(extra={})=>({id:'10001',originalID:'10000',productID:products[0].id,accountToken:owner,signedJWS:signed,...extra});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
function fixture(options={}) {
 let user=owner,available=true,synced=0;
 const calls=[];const native={identity:async()=>({id:'9001',environment:options.environment??'Sandbox',signedJWS:signed}),products:async()=>products,purchase:async(...args)=>{calls.push(['purchase',...args]);return options.purchase?options.purchase(...args):{state:'purchased',transaction:transaction()};},transactions:async()=>options.transactions??[transaction()],restore:async()=>{calls.push(['restore']);return options.transactions??[transaction()];},finish:async id=>{calls.push(['finish',id]);if(options.finish)await options.finish(id);},manage:async()=>{calls.push(['manage']);}};
 const client=createStoreKitClient({native:options.unsupported?null:native,purchasesAvailable:options.purchasesAvailable,available:()=>available,session:async()=>({id:user,token:'captured-'+user}),onSynced:()=>synced++,request:async(path,token,body)=>{
  calls.push(['request',path,token,body]);if(options.request)return options.request(path,token,body);
  if(path.endsWith('/config'))return{owner:user,environment:'Sandbox',canPurchase:options.canPurchase??true,products:options.allowedProducts??catalog.APPLE_PRODUCTS,reason:'fixture denied'};
  if(path.endsWith('/intent'))return{owner:user,productId:body.productId,environment:options.environment??'Sandbox',appTransactionID:'9001',allowIntroductoryOffer:options.intro??false,introductorySignature:body.productId.endsWith('.monthly')?signed:null,trialEligibility:options.eligibility??'ineligible'};
  if(path.endsWith('/sync'))return{owner,acknowledged:true,transactionId:'10001'};
  if(path==='/api/membership')return{owner:user,subscription:options.membership??null};
  throw Error('Unexpected request');
 }});client.setOwner(owner);
 return{client,native,calls,session:value=>{user=value;client.setOwner(value);},available:value=>available=value,synced:()=>synced};
}
test('six owner-confirmed products use localized prices and one group; fan/changed terms are rejected',()=>{
 assert.equal(storeProducts(products).length,6);assert.equal(storeProducts([{...products[0],currency:'EUR',price:'5.99',displayPrice:'5,99 €'}])[0].displayPrice,'5,99 €');
 for(const value of [[...products,products[0]],[{...products[0],id:'hoopcheck.fan.monthly'}],[{...products[0],trialDays:14}],[{...products[0],months:3}],[products[0],{...products[1],groupID:'9000'}],[{...products[0],price:'NaN'}]])assert.throws(()=>storeProducts(value));
});
test('purchase passes signed intent, immutable owner and quoted price; only server acknowledgement finishes it',async()=>{
 const f=fixture();const prepared=await f.client.prepare(products[0]);assert.equal(prepared.hasTrial,false);assert.equal(await f.client.purchase(prepared),'purchased');
 assert.deepEqual(f.calls.find(c=>c[0]==='purchase').slice(1),[products[0].id,owner,'9001',signed,'4.99','USD']);
 const syncIndex=f.calls.findIndex(c=>c[1]==='/api/mobile/purchases/sync'),finishIndex=f.calls.findIndex(c=>c[0]==='finish');assert.ok(finishIndex>syncIndex);assert.equal(f.synced(),1);
});
test('unexpected introductory metadata and stale eligibility are rejected',async()=>{
 assert.throws(()=>storeProducts([{...products[0],trialDays:7,appleIntroEligible:true}]));
 for(const environment of ['Sandbox','Production']){
  for(const eligibility of ['unverified','eligible']) await assert.rejects(fixture({environment,eligibility}).client.prepare(products[0]),/preparation/);
  await assert.rejects(fixture({environment,intro:true}).client.prepare(products[0]),/preparation/);
 }
});
test('pending approval and cancellation never synchronize, finish or optimistically grant access',async()=>{
 for(const state of ['pending','cancelled']){const f=fixture({purchase:async()=>({state})});assert.equal(await f.client.purchase(await f.client.prepare(products[0])),state);assert.equal(f.synced(),0);assert.equal(f.calls.some(c=>c[1]==='/api/mobile/purchases/sync'||c[0]==='finish'),false);}
});
test('an uncertain server write remains unfinished for a later restore',async()=>{
 const f=fixture({request:async path=>{if(path.endsWith('/sync'))throw Error('response lost');throw Error('unused');}});
 await assert.rejects(f.client.receive(transaction()),/response lost/);assert.equal(f.calls.some(c=>c[0]==='finish'),false);assert.equal(f.synced(),0);
});
test('malformed or wrong-owner acknowledgements cannot finish a purchase',async()=>{
 for(const reply of [{owner,acknowledged:false,transactionId:'10001'},{owner:other,acknowledged:true,transactionId:'10001'},{owner,acknowledged:true,transactionId:'999'}]){const f=fixture({request:async()=>reply});await assert.rejects(f.client.receive(transaction()));assert.equal(f.calls.some(c=>c[0]==='finish'),false);}
});
test('switching accounts while a server acknowledgement is pending cannot finish or refresh the next account',async()=>{
 const pending=deferred();const f=fixture({request:async()=>pending.promise});const work=f.client.receive(transaction());await new Promise(resolve=>setImmediate(resolve));f.session(other);pending.resolve({owner,acknowledged:true,transactionId:'10001'});await assert.rejects(work,/account changed/);assert.equal(f.calls.some(c=>c[0]==='finish'),false);assert.equal(f.synced(),0);
});
test('switching away and back invalidates a prepared purchase before the native payment sheet',async()=>{
 const f=fixture(),prepared=await f.client.prepare(products[0]);f.session(other);f.session(owner);await assert.rejects(f.client.purchase(prepared),/account changed/);assert.equal(f.calls.some(c=>c[0]==='purchase'),false);
});
test('a purchase completing after sign-out remains unfinished and cannot activate another account',async()=>{
 const pending=deferred(),f=fixture({purchase:async()=>pending.promise});const work=f.client.purchase(await f.client.prepare(products[0]));await new Promise(resolve=>setImmediate(resolve));f.session(null);pending.resolve({state:'purchased',transaction:transaction()});await assert.rejects(work,/account changed/);assert.equal(f.calls.some(c=>c[1]==='/api/mobile/purchases/sync'||c[0]==='finish'),false);
});
test('foreign-owned receipts are never transmitted, finished or reassigned',async()=>{
 const f=fixture({transactions:[transaction({accountToken:other})]});const result=await f.client.restore();assert.equal(result.foreign,1);assert.equal(result.restored,0);assert.equal(f.calls.some(c=>c[0]==='finish'||c[0]==='request'),false);
});
test('duplicate observer and restore callbacks share one acknowledgement and finish',async()=>{
 const pending=deferred(),f=fixture({request:async()=>pending.promise});const a=f.client.receive(transaction()),b=f.client.receive(transaction());await new Promise(resolve=>setImmediate(resolve));pending.resolve({owner,acknowledged:true,transactionId:'10001'});assert.deepEqual(await Promise.all([a,b]),[true,true]);assert.equal(f.calls.filter(c=>c[0]==='finish').length,1);await f.client.receive(transaction());assert.equal(f.calls.filter(c=>c[0]==='finish').length,1);
});
test('native finish failure is retried without claiming membership synchronization succeeded',async()=>{
 let attempts=0;const f=fixture({finish:async()=>{if(++attempts===1)throw Error('native finish failed');}});await assert.rejects(f.client.receive(transaction()));assert.equal(f.synced(),0);assert.equal(await f.client.receive(transaction()),true);assert.equal(attempts,2);assert.equal(f.synced(),1);
});
test('background/security gates defer automatic scans and callbacks until foreground recovery',async()=>{
 const f=fixture();f.available(false);assert.equal((await f.client.scan()).restored,0);assert.equal(await f.client.receive(transaction()),false);assert.equal(f.calls.length,0);f.available(true);assert.equal((await f.client.scan()).restored,1);
});
test('restoration is user-initiated; automatic scans never invoke AppStore.sync',async()=>{
 const f=fixture();await f.client.scan();assert.equal(f.calls.some(c=>c[0]==='restore'),false);await f.client.restore();assert.equal(f.calls.filter(c=>c[0]==='restore').length,1);
});
test('unsupported native billing and invalid optional API configuration do not prevent client initialization',async()=>{
 const f=fixture({unsupported:true});assert.equal(f.client.supported,false);assert.equal((await f.client.scan()).restored,0);await assert.rejects(f.client.restore(),/next iPhone/);
 let calls=0;for(const origin of ['http://unsafe.test','https://user:pass@unsafe.test','https://api.test/path','bad-url']){const request=storeRequest(origin,async()=>{calls++;});await assert.rejects(request('/api/membership','secret'));}assert.equal(calls,0);
});
test('membership reads validate provider/expiry and cannot consume another account response',async()=>{
 const subscription={plan:'premium',status:'active',access_status:'premium',current_period_end:'2099-01-01T00:00:00Z',cancel_at_period_end:false,billing_interval:'year',provider:'apple'};assert.equal((await fixture({membership:subscription}).client.membership()).provider,'apple');
 for(const value of [{...subscription,provider:'owner'},{...subscription,current_period_end:'invalid'}])await assert.rejects(fixture({membership:value}).client.membership());
 await assert.rejects(fixture({request:async()=>({owner:other,subscription})}).client.membership());
});
test('billing controls serialize native presentations and stale quotes require review again',async()=>{
 const pending=deferred(),f=fixture({purchase:async()=>pending.promise}),prepared=await f.client.prepare(products[0]);const work=f.client.purchase(prepared);await new Promise(resolve=>setImmediate(resolve));await assert.rejects(f.client.restore(),/already in progress/);await assert.rejects(f.client.manage(),/already in progress/);pending.resolve({state:'cancelled'});await work;await assert.rejects(f.client.purchase({...prepared,createdAt:Date.now()-600000}),/expired/);
});
test('membership HTTP requests capture the JWT, refuse redirects and never cache receipts',async()=>{
 let call;const request=storeRequest('https://isolated.test',async(...args)=>{call=args;return Response.json({owner});});await request('/api/mobile/purchases/sync','captured-token',{signedTransaction:signed});assert.equal(call[0],'https://isolated.test/api/mobile/purchases/sync');assert.equal(call[1].headers.Authorization,'Bearer captured-token');assert.equal(call[1].cache,'no-store');assert.equal(call[1].redirect,'error');assert.deepEqual(JSON.parse(call[1].body),{signedTransaction:signed});await assert.rejects(request('/external','token'));
});


test('native offers follow server product permissions while restoration remains independent',async()=>{
 const allowed=catalog.APPLE_PRODUCTS.filter(value=>value.plan==='premium');
 const f=fixture({allowedProducts:allowed});const listed=await f.client.catalog();assert.equal(listed.products.length,3);assert.ok(listed.products.every(value=>value.id.startsWith('hoopcheck.premium.')));
 const denied=fixture({canPurchase:false});assert.equal((await denied.client.catalog()).products.length,0);assert.equal((await denied.client.restore()).restored,1);
});


test('iOS 15 keeps restoration without offering a purchase that needs iOS 16 app identity',async()=>{
 const f=fixture({purchasesAvailable:false});const result=await f.client.catalog();assert.equal(result.canPurchase,false);assert.match(result.reason,/iOS 16/);assert.equal(result.products.length,0);await assert.rejects(f.client.prepare(products[0]),/iOS 16/);assert.equal(f.calls.some(c=>c[0]==='request'),false);assert.equal((await f.client.restore()).restored,1);
});
test('membership transport rejects HTML, empty and primitive JSON without exposing parser errors', async()=>{
 for(const response of [new Response('<html>proxy failure</html>',{status:502}),new Response('',{status:200}),Response.json(null),Response.json([]),Response.json('unexpected')]) {
  await assert.rejects(storeRequest('https://api.test',async()=>response)('/api/membership','owner-token'),/Membership service returned an invalid response/);
 }
 assert.deepEqual(await storeRequest('https://api.test',async()=>Response.json({owner,subscription:null}))('/api/membership','owner-token'),{owner,subscription:null});
});
test('an undeployed membership route reports service availability and can recover after deployment', async()=>{
 let calls=0;
 const request=storeRequest('https://api.test',async()=>++calls===1
  ? new Response('<html>private proxy diagnostic</html>',{status:404})
  : Response.json({owner,subscription:null}));
 await assert.rejects(request('/api/membership','owner-token'),error=>
  error.message==='Membership service is not available on this server. Please try again later.');
 assert.deepEqual(await request('/api/membership','owner-token'),{owner,subscription:null});
 for(const path of ['/api/mobile/purchases/config','/api/mobile/purchases/intent','/api/mobile/purchases/sync']) {
  await assert.rejects(storeRequest('https://api.test',async()=>new Response('',{status:404}))(path,'owner-token'),/not available on this server/);
 }
});

test('verified disabled catalog accepts a null environment without reading StoreKit products',async()=>{
 const f=fixture({request:async()=>({owner,environment:null,products:[],canPurchase:false,reason:'Not available yet.'})});
 f.native.products=async()=>{throw Error('must not read products');};
 assert.deepEqual(await f.client.catalog(),{products:[],canPurchase:false,reason:'Not available yet.'});
 for(const payload of [{owner,environment:null,canPurchase:true,products:catalog.APPLE_PRODUCTS},{owner:other,environment:null,canPurchase:false},{owner,environment:'invalid',canPurchase:false}]){
  await assert.rejects(fixture({request:async()=>payload}).client.catalog(),/could not be verified/);
 }
});

test('restore does not let an uncertain transaction block a later verified one',async()=>{
 const valid=transaction();
 const deferredReceipt=transaction({id:'10002',signedJWS:'x'.repeat(40)+'.'+'y'.repeat(40)+'.'+'z'.repeat(80)});
 const f=fixture({transactions:[deferredReceipt,valid],request:async(path,token,body)=>{
  assert.equal(path,'/api/mobile/purchases/sync');
  assert.equal(token,'captured-'+owner);
  if(body.signedTransaction===deferredReceipt.signedJWS)throw Error('receipt verification unavailable');
  return {owner,acknowledged:true,transactionId:valid.id};
 }});
 assert.deepEqual(await f.client.restore(),{restored:1,foreign:0,failed:1});
 assert.deepEqual(f.calls.filter(c=>c[0]==='finish'),[['finish',valid.id]]);
});


test('production preparation rejects a stale eligible trial response',async()=>{
 const denied=fixture({environment:'Production',intro:true,eligibility:'eligible'});await assert.rejects(denied.client.prepare(products[0]),/preparation/);assert.equal(denied.calls.some(c=>c[0]==='purchase'),false);
 const allowed=fixture({environment:'Production',intro:false,eligibility:'ineligible'});const prepared=await allowed.client.prepare(products[0]);assert.equal(prepared.hasTrial,false);await assert.rejects(allowed.client.purchase({...prepared,hasTrial:true}),/introductory offer/);assert.equal(allowed.calls.some(c=>c[0]==='purchase'),false);
});

test('isolated StoreKit transport refuses foreign issuer and redirects before exposing receipt response',async()=>{
 const api='https://review.example.test',context=reviewContext.createAppleReviewContext({enabled:true,database:reviewContext.REVIEW_SUPABASE_ORIGIN,api,approvedApi:api});
 const now=Math.floor(Date.now()/1000),claims={iss:context.issuer,aud:'authenticated',role:'authenticated',is_anonymous:false,sub:owner,
  session_id:'33333333-3333-4333-8333-333333333333',iat:now-1,exp:now+600,aal:'aal1'};
 const token=(extra={})=>'head.'+Buffer.from(JSON.stringify({...claims,...extra})).toString('base64url')+'.signature';
 let calls=0,read=0,redirected=false,responseUrl=api+'/api/membership',cohortOwner=owner,cohortRedirected=false;
 let fixtureProof=Buffer.from(JSON.stringify([1,context.issuer,context.api,owner,claims.session_id,'fixture-generation-001',Date.now()+120000])).toString('base64url')+'.'+Buffer.alloc(32,7).toString('base64url');
 const request=reviewStoreRequest(context,async(url,init)=>{
  calls++;assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
  if(url===api+'/api/mobile/review/cohort')return{ok:true,status:200,url,redirected:cohortRedirected,json:async()=>({owner:cohortOwner,session:claims.session_id,proof:fixtureProof})};
  assert.equal(url,api+'/api/membership');assert.equal(new Headers(init.headers).get('x-hoopcheck-review-cohort'),fixtureProof);
  return{ok:true,status:200,url:responseUrl,redirected,json:async()=>{read++;return{owner,subscription:null}}};
 });
 await assert.rejects(request('/api/membership',token({iss:reviewContext.PRODUCTION_SUPABASE_ORIGIN+'/auth/v1'})));
 await assert.rejects(request('https://hoopcheck.online/api/membership',token()));
 await assert.rejects(request('/api/mobile/play/purchases/verify',token()));assert.equal(calls,0);
 assert.equal((await request('/api/membership',token())).owner,owner);assert.equal(read,1);
 redirected=true;await assert.rejects(request('/api/membership',token()));assert.equal(read,1);
 redirected=false;responseUrl='https://hoopcheck.online/api/membership';await assert.rejects(request('/api/membership',token()));assert.equal(read,1);
 cohortOwner=other;const before=calls;await assert.rejects(request('/api/membership',token()));assert.equal(calls,before+1);
 cohortOwner=owner;cohortRedirected=true;await assert.rejects(request('/api/membership',token()));assert.equal(calls,before+2);
 cohortRedirected=false;fixtureProof='fixture.'+Buffer.alloc(32,7).toString('base64url');
 await assert.rejects(request('/api/membership',token()));assert.equal(calls,before+3);assert.equal(read,1);
 await assert.rejects(request('/api/membership',token({client_id:null})));assert.equal(calls,before+3);
});
