import './app-review-admission.test.mjs';
import assert from 'node:assert/strict';import test from 'node:test';import {readFileSync}from'node:fs';import{createRequire}from'node:module';import{generateKeyPairSync}from'node:crypto';import ts from'typescript';
const require=createRequire(import.meta.url);
function compile(path,imports=require){const compiled={exports:{}};const source=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','exports','module',source)(imports,compiled.exports,compiled);return compiled.exports;}
const products=compile('../lib/billing/apple-products.ts');const stripeMode=compile('../lib/stripe-key-mode.ts');const core=compile('../lib/auth/mfa-core.ts');
const reviewContext=compile('../lib/auth/apple-review-context.ts');
const reviewAdmission=compile('../lib/server/apple/review-admission.ts',name=>name==='../../auth/apple-review-context'?reviewContext:name==='./review-cohort-proof'?compile('../lib/server/apple/review-cohort-proof.ts',require):require(name));
const reviewOperation=compile('../lib/server/apple/review-operation.ts',name=>name==='server-only'?{}:name==='./review-admission'?reviewAdmission:require(name));
const proofs=compile('../lib/server/apple/proofs.ts',name=>name==='server-only'?{}:name==='../../billing/apple-products'?products:require(name));
const service=compile('../lib/server/apple/service.ts',name=>name==='server-only'?{}:name==='../../auth/mfa-core'?core:name==='../../stripe-key-mode'?stripeMode:name==='../../billing/apple-products'?products:name==='./review-admission'?reviewAdmission:name==='./review-operation'?reviewOperation:name==='./proofs'?proofs:require(name));
const http=compile('../lib/server/apple/http.ts',name=>name==='./review-admission'?reviewAdmission:name==='./review-operation'?reviewOperation:name==='./proofs'?proofs:require(name));
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const now=Date.now();
const transaction=(extra={})=>({bundleId:products.APPLE_BUNDLE_ID,environment:'Sandbox',type:'Auto-Renewable Subscription',inAppOwnershipType:'PURCHASED',transactionId:'10001',originalTransactionId:'10000',appAccountToken:owner,appTransactionId:'9001',productId:'hoopcheck.pro.monthly',purchaseDate:now-86400000,expiresDate:now+6*86400000,signedDate:now,price:0,currency:'USD',offerType:1,offerDiscountType:'FREE_TRIAL',...extra});
function fixture(options={}){
 const calls=[];let verified=0,readCurrent=0;
 const tables={apple_billing_config:{enabled:true,environment:'Sandbox'},profiles:{account_type:'player',moderation_status:'normal'},account_deletion_requests:null,subscriptions:null,apple_memberships:[],play_memberships:[],...options.tables};
 const db={from:table=>{
   const filters=[];const query={select:()=>query,eq:(key,value)=>{filters.push([key,value]);return query;},in:()=>query,limit:()=>query,order:()=>query,
    maybeSingle:async()=>{let data=tables[table];if(Array.isArray(data))data=data.filter(row=>filters.every(([key,value])=>row[key]===value))[0]??null;return{data,error:null};},
    then:(yes,no)=>Promise.resolve({data:tables[table],error:null}).then(yes,no)};return query;
 },rpc:async(name,args)=>{calls.push({name,args});if(options.rpcError===name)return{data:null,error:Error('fixture DB failure')};return{data:name==='apple_take_purchase_intent'?(options.budget??true):name==='apple_reserve_trial'?(options.trial??true):name==='apple_record_membership'?{acknowledged:true,status:'active'}:null,error:null};}};
 const provider={environment:'Sandbox',verifyApp:async()=>{if(options.badApp)throw Error('invalid Apple signature');return{id:'9001',environment:'Sandbox'};},
 verifyTransaction:async(_,user)=>{verified++;if(options.badSignature)throw Error('invalid Apple signature');return proofs.checkedTransaction(transaction(options.observed),'Sandbox',user);},
 currentStatus:async(id,user)=>{readCurrent++;assert.equal(id,'10000');assert.equal(user,owner);return{...proofs.checkedTransaction(transaction({productId:'hoopcheck.premium.monthly',...options.current}),'Sandbox',user),status:1,autoRenewStatus:1};},
 verifyNotification:async()=>{if(options.badSignature)throw Error('invalid Apple signature');return options.notification??{notificationUUID:'33333333-3333-4333-8333-333333333333',data:{signedTransactionInfo:'fixture-proof'}};},
 introductorySignature:(product,allow,id)=>{calls.push({name:'signature',args:{product,allow,id}});return 'fixture-signed-intro';}};
 return{db,provider,calls,counts:()=>({verified,readCurrent})};
}
test('Apple configuration fails closed and Sandbox cannot target production data',()=>{
 assert.throws(()=>proofs.appleConfiguration({}),/not available/);
 const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});const key=privateKey.export({format:'pem',type:'pkcs8'}).toString();
 const valid={APPLE_IAP_ENABLED:'true',APPLE_IAP_ENVIRONMENT:'Sandbox',APPLE_IAP_KEY_ID:'TESTKEY001',APPLE_IAP_ISSUER_ID:owner,APPLE_IAP_PRIVATE_KEY:key,NEXT_PUBLIC_SUPABASE_URL:'https://oibsppyngtbfaitlxlvl.supabase.co'};
 assert.equal(proofs.appleConfiguration(valid).environment,'Sandbox');
 for(const extra of [{VERCEL_ENV:'production'},{NEXT_PUBLIC_SUPABASE_URL:'https://ucbdceaieyenljcwlhnj.supabase.co'},{APPLE_IAP_ENVIRONMENT:'Xcode'},{APPLE_IAP_PRIVATE_KEY:'invalid'}])assert.throws(()=>proofs.appleConfiguration({...valid,...extra}));
});
test('Apple PKCS8 normalization accepts only equivalent complete P-256 key encodings',()=>{
 const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey;
 const pem=key.export({format:'pem',type:'pkcs8'}).toString();
 const der=key.export({format:'der',type:'pkcs8'});
 const body=der.toString('base64');
 const wrap=value=>'-----BEGIN PRIVATE KEY-----\n'+value+'\n-----END PRIVATE KEY-----\n';
 const good=[
  ['normal',pem],['trim',pem.trim()],['BOM','\uFEFF'+pem],['CRLF',pem.replace(/\n/g,'\r\n')],
  ['esc LF',pem.replace(/\n/g,'\\n')],['esc CRLF',pem.replace(/\n/g,'\\r\\n')],
  ['JSON string',JSON.stringify(pem)],['paired quotes','"'+pem+'"'],
  ['flattened envelope','-----BEGIN PRIVATE KEY-----'+body+'-----END PRIVATE KEY-----'],
   ['indentation',wrap(body.replace(/.{1,16}/g,chunk=>'  '+chunk+'\t\n'))],
 ];
 for(const [name,value] of good)assert.ok(proofs.normalizeApplePrivateKey(value)===pem,name);
 const nonCanonical=(body.endsWith('==')?body.slice(0,-3)+'B==':body.endsWith('=')?body.slice(0,-2)+'B=':body+'=');
 const bad=[
  ['missing',undefined,'apple_private_key_missing'],
  ['overbound','A'.repeat(8193),'apple_private_key_format'],
  ['single quote boundary','"'+pem,'apple_private_key_wrapper'],
  ['filename','SubscriptionKey_fixture.p8','apple_private_key_pem_boundary'],
  ['body only',body,'apple_private_key_pem_boundary'],
  ['missing trailer',pem.replace('-----END PRIVATE KEY-----',''),'apple_private_key_pem_boundary'],
  ['arbitrary trailer',pem+'not a key','apple_private_key_pem_boundary'],
  ['two keys',pem+pem,'apple_private_key_body'],
  ['noncanonical padding',wrap(nonCanonical),'apple_private_key_body'],
  ['DER trailing byte',wrap(Buffer.concat([der,Buffer.from([0])]).toString('base64')),'apple_private_key_body'],
  ['wrong curve',generateKeyPairSync('ec',{namedCurve:'secp384r1'}).privateKey.export({format:'pem',type:'pkcs8'}).toString(),'apple_private_key_curve'],
  ['SEC1 envelope disguised',wrap(key.export({format:'der',type:'sec1'}).toString('base64')),'apple_private_key_import'],
 ];
 for(const [name,value,code] of bad)assert.throws(()=>proofs.normalizeApplePrivateKey(value),error=>error instanceof proofs.ApplePrivateKeyError&&error.code===code&&error.message===code,name);
});
test('Apple PKCS8 accepts legitimate optional attributes but rejects malformed or nonfunctional P-256 keys',()=>{
 const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey;
 const pem=key.export({format:'pem',type:'pkcs8'}).toString(), der=key.export({format:'der',type:'pkcs8'});
 // All bytes in this fixture are generated here; no actual signing credential.
 const tlv=(tag,value)=>Buffer.concat([Buffer.from([tag]),value.length<128?Buffer.from([value.length]):Buffer.from([0x81,value.length]),value]);
 const parts=(input)=>{let offset=0,out=[];while(offset<input.length){const tag=input[offset++];let length=input[offset++];if(length&128){let count=length&127;length=0;while(count--)length=length*256+input[offset++];}const value=input.subarray(offset,offset+length);assert.equal(value.length,length);offset+=length;out.push([tag,value]);}assert.equal(offset,input.length);return out;};
 const pack=fields=>tlv(0x30,Buffer.concat(fields.map(([tag,value])=>tlv(tag,value))));
 const outer=parts(parts(der)[0][1]), inner=parts(parts(outer[2][1])[0][1]);
 const enc=value=>'-----BEGIN PRIVATE KEY-----\n'+value.toString('base64')+'\n-----END PRIVATE KEY-----\n';
 // RFC 5208 attributes [0] IMPLICIT SET OF Attribute; PKCS#9 friendlyName.
 const attribute=tlv(0x30,Buffer.concat([Buffer.from('06092a864886f70d010914','hex'),tlv(0x31,tlv(0x1e,Buffer.from([0,84])))]));
 const withAttribute=pack([...outer,[0xa0,attribute]]);
 assert.ok(!withAttribute.equals(der));
 assert.ok(proofs.normalizeApplePrivateKey(enc(withAttribute))===pem);
 const withoutPublic=pack([...outer.slice(0,2),[4,pack(inner.filter(([tag])=>tag!==0xa1))]]);
 assert.ok(proofs.normalizeApplePrivateKey(enc(withoutPublic)).startsWith('-----BEGIN PRIVATE KEY-----'));
 const malformed=pack([...outer,[5,Buffer.alloc(0)]]);
 assert.throws(()=>proofs.normalizeApplePrivateKey(enc(malformed)),error=>error instanceof proofs.ApplePrivateKeyError&&error.code==='apple_private_key_import');
 const zeroScalar=pack([...outer.slice(0,2),[4,pack(inner.map(([tag,value])=>[tag,tag===4?Buffer.alloc(value.length):value]))]]);
 assert.throws(()=>proofs.normalizeApplePrivateKey(enc(zeroScalar)),error=>error instanceof proofs.ApplePrivateKeyError&&error.code==='apple_private_key_parse');
});
test('actual Apple verifier rejects a fabricated proof despite plausible decoded claims',async()=>{
 const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});const config={environment:'Sandbox',keyID:'TESTKEY001',issuerID:owner,key:privateKey.export({format:'pem',type:'pkcs8'}).toString()};
 assert.equal(proofs.appleTrustRoots().length,3);const provider=proofs.appleServices(config);const forged=Buffer.from('{"alg":"ES256","x5c":[]}').toString('base64url')+'.'+Buffer.from(JSON.stringify(transaction())).toString('base64url')+'.'+Buffer.alloc(64).toString('base64url');
 await assert.rejects(provider.verifyTransaction(forged,owner));
});
test('verified transaction policy rejects cross-account/bundle/environment/fan/family and invalid trial terms',()=>{
 assert.equal(proofs.checkedTransaction(transaction(),'Sandbox',owner).productId,'hoopcheck.pro.monthly');
 for(const extra of [{appAccountToken:other},{bundleId:'other.app'},{environment:'Production'},{productId:'hoopcheck.fan.monthly'},{inAppOwnershipType:'FAMILY_SHARED'},{signedDate:now+600000},{expiresDate:1},{offerDiscountType:'FREE_TRIAL',productId:'hoopcheck.pro.annual'},{offerDiscountType:'FREE_TRIAL',expiresDate:now+8*86400000},{price:-1}])assert.throws(()=>proofs.checkedTransaction(transaction(extra),'Sandbox',owner));
});
test('purchase synchronization persists the independently verified live Apple status and acknowledges only after DB success',async()=>{
 const f=fixture();const result=await service.synchronizeApple(f.db,owner,'fixture-proof',f.provider);assert.equal(result.acknowledged,true);assert.deepEqual(f.counts(),{verified:1,readCurrent:1});
 const record=f.calls.find(call=>call.name==='apple_record_membership');assert.equal(record.args.p_user,owner);assert.equal(record.args.p_current.productId,'hoopcheck.premium.monthly');assert.equal(record.args.p_observed.productId,'hoopcheck.pro.monthly');
 const failed=fixture({rpcError:'apple_record_membership'});await assert.rejects(service.synchronizeApple(failed.db,owner,'fixture-proof',failed.provider),/could not be confirmed/);
});
test('unverified proofs, disabled billing and foreign ownership never reach a membership write',async()=>{
 for(const options of [{badSignature:true},{tables:{apple_billing_config:{enabled:false,environment:'Sandbox'}}},{observed:{appAccountToken:other}}]){const f=fixture(options);await assert.rejects(service.synchronizeApple(f.db,owner,'fixture-proof',f.provider));assert.equal(f.calls.some(call=>call.name==='apple_record_membership'),false);}
});
test('paid-only Apple intents use a signed monthly denial without reserving trial history',async()=>{
 for(const prior of [true,false]){const f=fixture({trial:prior});const result=await service.purchaseIntent(f.db,f.db,owner,{productId:'hoopcheck.pro.monthly',signedAppTransaction:'fixture-app'},f.provider);assert.equal(result.allowIntroductoryOffer,false);assert.equal(result.trialEligibility,'ineligible');assert.equal(result.owner,owner);assert.deepEqual(f.calls.find(c=>c.name==='signature').args,{product:'hoopcheck.pro.monthly',allow:false,id:'9001'});assert.equal(f.calls.some(c=>c.name==='apple_reserve_trial'),false);}
 const annual=fixture();const result=await service.purchaseIntent(annual.db,annual.db,owner,{productId:'hoopcheck.pro.annual',signedAppTransaction:'fixture-app'},annual.provider);assert.equal(result.introductorySignature,null);assert.equal(annual.calls.some(c=>c.name==='apple_reserve_trial'),false);
});
test('unpriced fans, pending deletion, existing Stripe billing, invalid app proof and rate limits prevent new purchases',async()=>{
 for(const options of [{tables:{profiles:{account_type:'fan'}}},{tables:{account_deletion_requests:{status:'pending'}}},{tables:{subscriptions:{stripe_subscription_id:'sub_fixture',status:'active'}}},{badApp:true},{budget:false}]){const f=fixture(options);await assert.rejects(service.purchaseIntent(f.db,f.db,owner,{productId:'hoopcheck.pro.monthly',signedAppTransaction:'fixture-app'},f.provider));assert.equal(f.calls.some(c=>c.name==='signature'),false);}
});
test('first-time-payer checks use paid invoice history and deny trials when history is unknown',async()=>{
 const customer={stripe_customer_id:'cus_fixture'};
 assert.equal(await service.stripeIntroHistory(null),'clear');
 assert.equal(await service.stripeIntroHistory({stripe_subscription_id:'sub_fixture'}),'unknown');
 assert.equal(await service.stripeIntroHistory(customer,{invoices:{list:async()=>({data:[{amount_paid:499}],has_more:false})}}),'paid');
 assert.equal(await service.stripeIntroHistory(customer,{invoices:{list:async()=>({data:[{amount_paid:0}],has_more:false})},subscriptions:{list:async()=>({data:[],has_more:false})}}),'clear');
 assert.equal(await service.stripeIntroHistory(customer,{invoices:{list:async()=>{throw Error('Stripe unavailable');}}}),'unknown');
});
test('notifications never reassign purchases or silently create unknown-owner entitlements',async()=>{
 const unknown=fixture();assert.equal((await service.appleNotification(unknown.db,'fixture-proof',unknown.provider)).received,true);assert.equal(unknown.calls.some(c=>c.name==='apple_record_membership'),false);
 const foreign=fixture({tables:{apple_memberships:[{environment:'Sandbox',original_transaction_id:'10000',user_id:other}]}});await assert.rejects(service.appleNotification(foreign.db,'fixture-proof',foreign.provider),/ownership conflict/);assert.equal(foreign.calls.some(c=>c.name==='apple_record_membership'),false);
 const owned=fixture({tables:{apple_memberships:[{environment:'Sandbox',original_transaction_id:'10000',user_id:owner}]}});await service.appleNotification(owned.db,'fixture-proof',owned.provider);assert.equal(owned.calls.filter(c=>c.name==='apple_record_membership').length,1);
});
test('bounded JSON parsing rejects oversized chunked input and private replies cannot be cached',async()=>{
 const large=new Request('https://fixture.test',{method:'POST',body:JSON.stringify({value:'x'.repeat(74000)})});await assert.rejects(http.appleJson(large),error=>error.status===413);
 await assert.rejects(http.appleJson(new Request('https://fixture.test',{method:'POST',body:'[]'})),error=>error.status===400);
 assert.deepEqual(await http.appleJson(new Request('https://fixture.test',{method:'POST',body:'{"signedTransaction":"fixture"}'})),{signedTransaction:'fixture'});
 assert.equal(http.appleReply({ok:true}).headers.get('cache-control'),'private, no-store');
});

test('a prior Stripe trial consumes cross-provider eligibility even without a paid invoice',async()=>{
 const history={invoices:{list:async()=>({data:[],has_more:false})},subscriptions:{list:async()=>({data:[{trial_start:Math.floor(now/1000)-3600}],has_more:false})}};
 assert.equal(await service.stripeIntroHistory({stripe_customer_id:'cus_fixture'},history),'trial_used');
 assert.equal(await service.stripeIntroHistory({stripe_customer_id:'cus_fixture'},history,now-7200000),'clear');
});
test('a live trial cannot be acknowledged when first-payer history is unknown',async()=>{
 const previous=process.env.STRIPE_SECRET_KEY;delete process.env.STRIPE_SECRET_KEY;
 try{const f=fixture({tables:{subscriptions:{stripe_customer_id:'cus_fixture'}}});await assert.rejects(service.synchronizeApple(f.db,owner,'fixture-proof',f.provider),error=>error.code==='apple_trial_unverified');assert.equal(f.calls.some(call=>call.name==='apple_record_membership'),false);}
 finally{if(previous===undefined)delete process.env.STRIPE_SECRET_KEY;else process.env.STRIPE_SECRET_KEY=previous;}
});

test('unknown history cannot produce an eligible signature even if a stale RPC reports true',async()=>{
 const previous=process.env.STRIPE_SECRET_KEY;delete process.env.STRIPE_SECRET_KEY;
 try{const f=fixture({tables:{subscriptions:{stripe_customer_id:'cus_fixture'}},trial:true});const intent=await service.purchaseIntent(f.db,f.db,owner,{productId:'hoopcheck.pro.monthly',signedAppTransaction:'fixture-app'},f.provider);assert.equal(intent.allowIntroductoryOffer,false);assert.equal(intent.trialEligibility,'ineligible');assert.equal(f.calls.find(c=>c.name==='signature').args.allow,false);}
 finally{if(previous===undefined)delete process.env.STRIPE_SECRET_KEY;else process.env.STRIPE_SECRET_KEY=previous;}
});


test('accelerated Sandbox trials remain isolated from seven-day production receipt rules',()=>{
 const fast=transaction({expiresDate:now-86400000+180000});
 assert.equal(proofs.checkedTransaction(fast,'Sandbox',owner).transactionId,'10001');
 assert.throws(()=>proofs.checkedTransaction({...fast,environment:'Production'},'Production',owner));
 assert.equal(proofs.checkedTransaction({...transaction(),environment:'Production'},'Production',owner).transactionId,'10001');
 const identity={bundleId:products.APPLE_BUNDLE_ID,receiptType:'Sandbox',appTransactionId:'9001',receiptCreationDate:now};
 assert.equal(proofs.checkedAppIdentity(identity,'Sandbox').id,'9001');
 assert.throws(()=>proofs.checkedAppIdentity({...identity,receiptType:'Production'},'Production'));
 assert.equal(proofs.checkedAppIdentity({...identity,receiptType:'Production',appAppleId:products.APPLE_APP_ID},'Production').id,'9001');
});

test('coach and manager purchases retain Premium-only rules while other role entitlements remain unchanged',async()=>{
 for(const role of['coach','manager']){
  const f=fixture({tables:{profiles:{account_type:role}}});const config=await service.appleCatalog(f.db,f.db,owner,f.provider);assert.equal(config.products.length,3);assert.ok(config.products.every(value=>value.plan==='premium'));
  await assert.rejects(service.purchaseIntent(f.db,f.db,owner,{productId:'hoopcheck.pro.monthly',signedAppTransaction:'fixture-app'},f.provider),error=>error.code==='apple_product_restricted');
  assert.equal((await service.purchaseIntent(f.db,f.db,owner,{productId:'hoopcheck.premium.annual',signedAppTransaction:'fixture-app'},f.provider)).productId,'hoopcheck.premium.annual');
 }
});
test('existing Apple billing blocks another native purchase and is freshly checked before a Stripe transition',async()=>{
 const owned={environment:'Sandbox',user_id:owner,original_transaction_id:'10000',verified_at:new Date().toISOString(),status:'active',current_period_end:new Date(Date.now()+86400000).toISOString()};
 const f=fixture({tables:{apple_memberships:[owned]}});assert.equal((await service.appleCatalog(f.db,f.db,owner,f.provider)).canPurchase,false);assert.equal(await service.applePreventsStripeCheckout(f.db,owner,()=>f.provider),true);assert.equal(f.counts().readCurrent,1);
 const empty=fixture();assert.equal(await service.applePreventsStripeCheckout(empty.db,owner,()=>{throw Error('must not load missing Apple credentials');}),false);
 const unavailable=fixture({tables:{apple_memberships:[owned]}});await assert.rejects(service.applePreventsStripeCheckout(unavailable.db,owner,()=>{throw Error('Apple disabled');}));
});



test('a subscription entering billing retry during refresh blocks a new purchase intent',async()=>{
 const owned={environment:'Sandbox',user_id:owner,original_transaction_id:'10000',verified_at:new Date().toISOString(),status:'expired',current_period_end:new Date(now-86400000).toISOString()};
 const f=fixture({tables:{apple_memberships:[owned]}});
 const rpc=f.db.rpc;
 f.db.rpc=async(name,args)=>{
  const result=await rpc(name,args);
  if(name==='apple_record_membership'&&!result.error){owned.status='billing_retry';}
  return result;
 };
 await assert.rejects(service.purchaseIntent(f.db,f.db,owner,{productId:'hoopcheck.pro.annual',signedAppTransaction:'fixture-app'},f.provider),error=>error.code==='apple_already_subscribed');
 assert.equal(f.counts().readCurrent,1);
 assert.equal(f.calls.some(call=>call.name==='signature'||call.name==='apple_reserve_trial'),false);
});

test('a new purchase or refund cannot be acknowledged against an older live Apple API state',async()=>{
 const paid={offerType:undefined,offerDiscountType:undefined,price:4990};
 const f=fixture({observed:{...paid,purchaseDate:now-3600000},current:{...paid,purchaseDate:now-7200000}});
 await assert.rejects(service.synchronizeApple(f.db,owner,'fixture-proof',f.provider),error=>error.code==='apple_status_pending');assert.equal(f.calls.some(value=>value.name==='apple_record_membership'),false);
 const refunded=fixture({observed:{...paid,revocationDate:now},current:paid});
 await assert.rejects(service.synchronizeApple(refunded.db,owner,'fixture-proof',refunded.provider),error=>error.code==='apple_status_pending');
});

test('disabled catalog is a verified empty response without initializing Apple signing or touching membership rows',async()=>{
 const f=fixture({tables:{apple_billing_config:{enabled:false,environment:null}}});
 const result=await service.readAppleCatalog(f.db,f.db,owner,()=>{throw Error('must not initialize signing');});
 assert.deepEqual(result,{owner,environment:null,products:[],canPurchase:false,reason:'New Apple purchases are not available yet. Existing memberships are unchanged.'});
 assert.deepEqual(f.calls,[]);
});
test('missing config and enabled billing without signing remain unavailable',async()=>{
 const missing=fixture({tables:{apple_billing_config:null}});
 await assert.rejects(service.readAppleCatalog(missing.db,missing.db,owner,()=>{throw Error('unexpected signing');}),/could not be verified/);
 const enabled=fixture();let calls=0;
 await assert.rejects(service.readAppleCatalog(enabled.db,enabled.db,owner,()=>{calls++;throw Error('signing missing');}),/signing missing/);
 assert.equal(calls,1);assert.deepEqual(enabled.calls,[]);
});

test('privileged Apple request checks the exact bearer against an active unfrozen session',async()=>{
 const env={NEXT_PUBLIC_SUPABASE_URL:'https://fixture.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'fixture-public',SUPABASE_SERVICE_ROLE_KEY:'fixture-service'};
 const before=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 try{
  const token='fixture.'+Buffer.from(JSON.stringify({sub:owner,exp:Math.floor(Date.now()/1000)+600,role:'authenticated',aal:'aal1'})).toString('base64url')+'.fixture';
  for(const active of [false,null,true]){
   const calls=[];
   const fake={createClient:(url,key,options)=>{
    calls.push(key);
    if(key===env.SUPABASE_SERVICE_ROLE_KEY)return{service:true};
    assert.equal(options.global.headers.Authorization,'Bearer '+token);
    return{auth:{getUser:async supplied=>{assert.equal(supplied,token);return{data:{user:{id:owner,email_confirmed_at:new Date().toISOString(),factors:[]}},error:null};}},rpc:async name=>{assert.equal(name,'confirm_active_account_session');return{data:active,error:active===null?Error('unavailable'):null};}};
   }};
   const candidate=compile('../lib/server/apple/service.ts',name=>name==='@supabase/supabase-js'?fake:name==='server-only'?{}:name==='../../auth/mfa-core'?core:name==='../../stripe-key-mode'?stripeMode:name==='../../billing/apple-products'?products:name==='./review-admission'?reviewAdmission:name==='./review-operation'?reviewOperation:name==='./proofs'?proofs:require(name));
   const request=new Request('https://fixture.invalid',{headers:{authorization:'Bearer '+token}});
   if(active===true){assert.equal((await candidate.appleRequest(request)).user.id,owner);assert.equal(calls.length,2);}
   else{await assert.rejects(candidate.appleRequest(request),error=>error.code==='account_unverified');assert.deepEqual(calls,[env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY]);}
  }
 }finally{for(const [k,v] of Object.entries(before)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
test('HoopFeed video signing requires an active allowed account and a bounded valid declaration', async () => {
 const env = {NEXT_PUBLIC_SUPABASE_URL:'https://fixture.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'fixture-public',SUPABASE_SERVICE_ROLE_KEY:'fixture-service'};
 const before = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
 Object.assign(process.env, env);
 const token = 'fixture.' + Buffer.from(JSON.stringify({sub:owner,exp:Math.floor(Date.now()/1000)+600,aal:'aal1'})).toString('base64url') + '.fixture';
 const bodyReader = compile('../lib/server/read-json-body.ts');
 const valid = {content_type:'video/mp4',size:1024};
 try {
  for (const [active, status, body, expected] of [
   [false, 'normal', valid, 403],
   [null, 'normal', valid, 403],
   [true, 'suspended', valid, 403],
   [true, 'normal', {...valid, size:-1}, 400],
   [true, 'normal', {...valid, content_type:'__proto__'}, 400],
   [true, 'normal', {...valid, content_type:'x'.repeat(1100)}, 413],
   [true, 'normal', valid, 200],
  ]) {
   let signed = 0;
   const tables = {profiles:{account_type:'player',moderation_status:status},membership_entitlements:{plan:'premium',status:'active'},admin_roles:[]};
   const admin = {
    auth: {getUser:async supplied => {
     assert.equal(supplied, token);
     return {data:{user:{id:owner,email_confirmed_at:'2026-01-01T00:00:00Z'}},error:null};
    }},
    from: table => {
     const result = {data:tables[table]};
     const query = {select:()=>query,eq:()=>query,maybeSingle:async()=>result,then:resolve=>Promise.resolve(result).then(resolve)};
     return query;
    },
    storage: {from:bucket => ({createSignedUploadUrl:async path => {
     assert.equal(bucket, 'hoopfeed-private-videos');
     assert.ok(path.startsWith(owner+'/'));
     signed++;
     return {data:{token:'fixture-upload'},error:null};
    }})},
   };
   const fake = {createClient:(_url,key,options) => {
    if (key === env.SUPABASE_SERVICE_ROLE_KEY) return admin;
    assert.equal(options.global.headers.Authorization,'Bearer '+token);
    return {rpc:async name => {
     assert.equal(name,'confirm_active_account_session');
     return {data:active,error:active===null?Error('unavailable'):null};
    }};
   }};
   const modules = {
    '@supabase/supabase-js':fake,
    '../../../../lib/membership-tier':compile('../lib/membership-tier.ts'),
    '../../../../lib/auth/mfa-core':core,
    '../../../../lib/server/read-json-body':bodyReader,
   };
   const route = compile('../app/api/hoopfeed/video-upload/route.ts',name=>modules[name]??require(name));
   const response = await route.POST(new Request('https://fixture.invalid',{
    method:'POST', headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body),
   }));
   assert.equal(response.status, expected);
   assert.equal(signed, expected===200?1:0);
  }
 } finally {
  for (const [key,value] of Object.entries(before)) {
   if (value===undefined) delete process.env[key];
   else process.env[key]=value;
  }
 }
});


test('held billing routes preserve owner-bound private responses and fail closed on unavailable config',async()=>{
 const parser=compile('../lib/billing/membership.ts');
 for(const config of [{enabled:false,environment:null},null,{enabled:"false",environment:null},{enabled:true,environment:null},{enabled:true,environment:"invalid"}]){
  const row={plan:'premium',status:'active',access_status:'premium',current_period_end:'2099-01-01T00:00:00Z',cancel_at_period_end:false,billing_interval:'year',provider:'stripe'};
  const f=fixture({tables:{apple_billing_config:config,membership_entitlements:{...row,stripe_subscription_id:'PRIVATE'}}});
  const actualMembership=compile('../lib/server/apple/membership.ts',name=>name==='server-only'?{}:name==='../../billing/membership'?parser:name==='./proofs'?proofs:name==='./service'?service:name==='./review-admission'?reviewAdmission:name==='./review-operation'?reviewOperation:require(name));
  const requestModes=[];
  const routeService={...service,appleRequest:async(request,requireEmail=true)=>{requestModes.push(requireEmail);assert.equal(new URL(request.url).searchParams.get('user'),other);return{scoped:f.db,db:f.db,user:{id:owner}};}};
  const imports=name=>name.endsWith('/apple/service')?routeService:name.endsWith('/apple/membership')?actualMembership:name.endsWith('/apple/http')?http:(()=>{throw Error(name);})();
  const membershipRoute=compile('../app/api/membership/route.ts',imports);
  const catalogRoute=compile('../app/api/mobile/purchases/config/route.ts',imports);
  const request=new Request('https://fixture.invalid/?user='+other);
  const membershipResponse=await membershipRoute.GET(request),catalogResponse=await catalogRoute.GET(request);
  assert.deepEqual(requestModes,[false,true]);
  for(const response of [membershipResponse,catalogResponse])assert.equal(response.headers.get('cache-control'),'private, no-store');
  if(config?.enabled===false){assert.equal(membershipResponse.status,200);assert.equal(catalogResponse.status,200);assert.deepEqual(await membershipResponse.json(),{owner,subscription:row});assert.deepEqual(await catalogResponse.json(),{owner,environment:null,products:[],canPurchase:false,reason:'New Apple purchases are not available yet. Existing memberships are unchanged.'});}
  else{assert.equal(membershipResponse.status,503);assert.equal(catalogResponse.status,503);}
  assert.deepEqual(f.calls,[]);
 }
});


test('anonymous identity cannot create a privileged billing client',async()=>{
 const env={NEXT_PUBLIC_SUPABASE_URL:'https://fixture.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'fixture-public',SUPABASE_SERVICE_ROLE_KEY:'fixture-service'};
 const before=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 try{
  for(const [anonymousUser,anonymousClaim,role] of [[true,false,'authenticated'],[false,true,'authenticated'],[false,false,'anon']]){
   const token='fixture.'+Buffer.from(JSON.stringify({sub:owner,exp:Math.floor(Date.now()/1000)+600,role,aal:'aal1',is_anonymous:anonymousClaim})).toString('base64url')+'.fixture';
   const calls=[];
   const fake={createClient:(_url,key,options)=>{
    calls.push(key);assert.equal(key,env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);assert.equal(options.global.headers.Authorization,'Bearer '+token);
    return{auth:{getUser:async supplied=>{assert.equal(supplied,token);return{data:{user:{id:owner,email_confirmed_at:'2026-01-01T00:00:00Z',is_anonymous:anonymousUser,factors:[]}},error:null};}},rpc:async()=>{throw Error('Denied identity must not reach session RPC');}};
   }};
   const candidate=compile('../lib/server/apple/service.ts',name=>name==='@supabase/supabase-js'?fake:name==='server-only'?{}:name==='../../auth/mfa-core'?core:name==='../../stripe-key-mode'?stripeMode:name==='../../billing/apple-products'?products:name==='./review-admission'?reviewAdmission:name==='./review-operation'?reviewOperation:name==='./proofs'?proofs:require(name));
   const request=new Request('https://fixture.invalid',{headers:{authorization:'Bearer '+token}});
   for(const requireEmail of [false,true])await assert.rejects(candidate.appleRequest(request,requireEmail),error=>error.code==='account_setup'&&error.status===403);
   assert.deepEqual(calls,[env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY]);
  }
 }finally{for(const [k,v] of Object.entries(before)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});


test('Google Play membership blocks Apple purchase without changing restoration',async()=>{
 const active={status:'active',current_period_end:new Date(now+86400000).toISOString(),verified_at:new Date(now-1000).toISOString()};
 const f=fixture({tables:{play_memberships:[active]}});
 assert.equal((await service.appleCatalog(f.db,f.db,owner,f.provider)).canPurchase,false);
 await assert.rejects(service.purchaseIntent(f.db,f.db,owner,{productId:'hoopcheck.pro.annual',signedAppTransaction:'fixture-app'},f.provider),e=>e.status===409);
 assert.equal(f.calls.length,0);
 assert.equal((await service.synchronizeApple(f.db,owner,'fixture-proof',f.provider)).acknowledged,true);
 const expired={...active,current_period_end:new Date(now-3600000).toISOString()};
 assert.equal(await service.playPreventsNewCheckout(fixture({tables:{play_memberships:[expired]}}).db,owner,now),false);
 for(const row of [{...expired,verified_at:new Date(now-7200000).toISOString()},{...expired,verified_at:'invalid'}])await assert.rejects(service.playPreventsNewCheckout(fixture({tables:{play_memberships:[row]}}).db,owner,now),e=>e.status===503);
 await assert.rejects(service.playPreventsNewCheckout(fixture({tables:{play_memberships:null}}).db,owner,now),e=>e.status===503);
});
test('production Apple trial hold signs negative eligibility without reserving a trial',async()=>{
 const f=fixture({tables:{apple_billing_config:{enabled:true,environment:'Production'}}});
 const provider={...f.provider,environment:'Production',verifyApp:async()=>({id:'9001',environment:'Production'})};
 const result=await service.purchaseIntent(f.db,f.db,owner,{productId:'hoopcheck.pro.monthly',signedAppTransaction:'fixture-app'},provider);
 assert.equal(result.allowIntroductoryOffer,false);assert.equal(result.trialEligibility,'ineligible');
 assert.equal(f.calls.some(c=>c.name==='apple_reserve_trial'),false);
 assert.equal(f.calls.find(c=>c.name==='signature').args.allow,false);
});

test('Apple billing is bound to the intended database and deployment in both environments',()=>{
 const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const key=privateKey.export({format:'pem',type:'pkcs8'}).toString();
 const common={APPLE_IAP_ENABLED:'true',APPLE_IAP_KEY_ID:'TESTKEY001',APPLE_IAP_ISSUER_ID:owner,APPLE_IAP_PRIVATE_KEY:key};
 const sandbox={...common,APPLE_IAP_ENVIRONMENT:'Sandbox',NEXT_PUBLIC_SUPABASE_URL:'https://oibsppyngtbfaitlxlvl.supabase.co/'};
 const prod={...common,APPLE_IAP_ENVIRONMENT:'Production',NEXT_PUBLIC_SUPABASE_URL:'https://ucbdceaieyenljcwlhnj.supabase.co',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production'};
 assert.equal(proofs.appleConfiguration(sandbox).environment,'Sandbox');
 assert.equal(proofs.appleConfiguration({...sandbox,VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'apple-test'}).environment,'Sandbox');
 assert.equal(proofs.appleConfiguration(prod).environment,'Production');
 for (const NEXT_PUBLIC_SUPABASE_URL of [
   undefined,'not-a-url','http://oibsppyngtbfaitlxlvl.supabase.co','https://oibsppyngtbfaitlxlvl.supabase.co/path',
   'https://oibsppyngtbfaitlxlvl.supabase.co/?q=1','https://oibsppyngtbfaitlxlvl.supabase.co/#x',
   'https://test-user@oibsppyngtbfaitlxlvl.supabase.co','https://other.supabase.co',
 ]) assert.throws(()=>proofs.appleConfiguration({...sandbox,NEXT_PUBLIC_SUPABASE_URL}),{code:'apple_environment'});
 for (const environment of [
   {...sandbox,VERCEL_TARGET_ENV:'production'},
   {...prod,NEXT_PUBLIC_SUPABASE_URL:sandbox.NEXT_PUBLIC_SUPABASE_URL},
   {...prod,VERCEL_ENV:'preview'},
   {...prod,VERCEL_ENV:undefined},
   {...prod,VERCEL_TARGET_ENV:'qa'},
 ]) assert.throws(()=>proofs.appleConfiguration(environment),{code:'apple_environment'});
});
