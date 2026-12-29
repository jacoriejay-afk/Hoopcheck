import assert from'node:assert/strict';import{test}from'node:test';import{readFileSync}from'node:fs';import ts from'typescript';
const compile=(path,imports)=>{const out={exports:{}};new Function('require','module','exports',ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(imports,out,out.exports);return out.exports;};
const tiers=compile('../lib/membership-tier.ts',()=>{}),mode=compile('../lib/stripe-key-mode.ts',()=>{});
const trialRollout=compile('../lib/stripe-trial-production-rollout.ts',()=>{});
const sandboxRollout=compile('../lib/stripe-trial-sandbox-rollout.ts',()=>{});
const owner='11111111-1111-4111-8111-111111111111',checkoutAttempt='aaaa1111-1111-4111-8111-111111111111';class AppleBillingError extends Error{}
function fixture(options={}){
 let stripeReads=0,checkouts=0,appleChecks=0;const calls=[],operations=[];
 const user={id:owner,email:'fixture@example.test',email_confirmed_at:options.unconfirmed?null:'2026-01-01T00:00:00Z'};
 const db={auth:{getUser:async()=>({data:{user:options.anonymous?null:user},error:null})},from:table=>{const query={select:()=>query,eq:(key,value)=>{assert.equal(value,owner);return query;},in:()=>query,limit:()=>query,maybeSingle:async()=>({data:table==='profiles'?{account_type:options.role??'player',moderation_status:options.moderation??'normal'}:table==='account_deletion_requests'?options.deletion??null:options.subscription??null,error:options.lookupError===table?Error('private fixture DB error'):null})};return query;},rpc:async(name,args)=>{
  if(name==='ambassador_checkout_attribution')return{data:null,error:null};
  operations.push(name);
  if(name==='deletion_admit_stripe_checkout_attempt'){
   assert.deepEqual(args,{p_attempt:checkoutAttempt,p_owner:owner,p_mode:process.env.STRIPE_CHECKOUT_MODE});
   return{data:options.admitCheckout??true,error:null};
  }
  if(name==='deletion_bind_stripe_checkout_attempt'){
   assert.deepEqual(args,{p_attempt:checkoutAttempt,p_owner:owner,p_mode:process.env.STRIPE_CHECKOUT_MODE,p_session:'cs_test_fixture'});
   return{data:options.bindCheckout??'bound-current',error:null};
  }
  assert.equal(args.p_user_id,owner);
  if(name==='reserve_stripe_trial')return{data:options.reserveTrial??true,error:null};
  if(name==='bind_stripe_trial_session'){
   assert.equal(args.p_session_id,'cs_test_fixture');return{data:options.bindTrial??true,error:null};
  }
  throw Error('Unexpected fixture RPC '+name);
 }};
 const Stripe=class{constructor(){return{prices:{list:async args=>{stripeReads++;if(options.expectedLookup)assert.deepEqual(args.lookup_keys,[options.expectedLookup]);return{data:[options.price??{id:'price_fixture',livemode:options.livePrice??false,currency:'usd',unit_amount:options.premium?999:499,type:'recurring',recurring:{interval:'month',interval_count:1}}]};}},customers:{list:async()=>{operations.push('history');return{data:options.hasHistory?[{id:'cus_fixture'}]:[]};}},
  subscriptions:{list:async()=>({data:options.hasHistory?[{id:'sub_old_fixture'}]:[]})},
  checkout:{sessions:{
   create:async (args,requestOptions)=>{operations.push('create');checkouts++;calls.push(args);if(process.env.HOOPCHECK_STRIPE_CHECKOUT_DELETION_FENCE_ENABLED==='true')assert.deepEqual(requestOptions,{idempotencyKey:'hoopcheck-checkout-'+checkoutAttempt});if(options.providerError)throw Error('synthetic lost response');return{id:'cs_test_fixture',url:'https://checkout.stripe.com/c/pay/fixture',client_reference_id:options.mismatchCheckout?'22222222-2222-4222-8222-222222222222':args.client_reference_id,metadata:args.metadata,livemode:process.env.STRIPE_CHECKOUT_MODE==='live'};},
   expire:async id=>{assert.equal(id,'cs_test_fixture');operations.push('expire');}
  }}};}};
 const {POST}=compile('../app/api/stripe/webhook/create-checkout/route.ts',name=>{
  if(name==='next/server')return{NextResponse:{json:(body,init)=>Response.json(body,init)}};
  if(name==='stripe')return{default:Stripe};
  if(name==='node:crypto')return{randomUUID:()=>checkoutAttempt};
  if(name==='@supabase/supabase-js')return{createClient:()=>db};
  if(name.endsWith('/stripe-key-mode'))return mode;
  if(name.endsWith('/membership-tier'))return tiers;
  if(name.endsWith('/stripe-trial-eligibility'))return compile('../lib/stripe-trial-eligibility.ts',()=>{});
  if(name.endsWith('/stripe-trial-recovery'))return compile('../lib/stripe-trial-recovery.ts',()=>{});
  if(name.endsWith('/stripe-trial-production-rollout'))return trialRollout;
  if(name.endsWith('/stripe-trial-sandbox-rollout'))return sandboxRollout;
  if(name.endsWith('/apple/proofs'))return{AppleBillingError};
  if(name.endsWith('/apple/service'))return{playPreventsNewCheckout:async(_,id)=>{assert.equal(id,owner);if(options.playUnavailable)throw Error('Fixture Play verification unavailable');return options.play??false;},applePreventsStripeCheckout:async(_,id)=>{assert.equal(id,owner);appleChecks++;if(options.appleUnavailable)throw Error('Fixture Apple verification unavailable');return options.apple??false;}};
  throw Error(name);
 });
 return{post:()=>POST(new Request((options.requestOrigin??'https://isolated.test')+'/api/stripe/webhook/create-checkout',{method:'POST',headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify({plan:options.premium?'premium':'pro',interval:options.interval??'month'})})),counts:()=>({stripeReads,checkouts,appleChecks}),calls,operations};
}
async function configured(work){const previous={...process.env};Object.assign(process.env,{VERCEL_ENV:'preview',STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_CHECKOUT_ENABLED:'true',STRIPE_CHECKOUT_MODE:'test',HOOPCHECK_STRIPE_CHECKOUT_DELETION_FENCE_ENABLED:'false',HOOPCHECK_STRIPE_TEST_SUPABASE_URL:'https://isolated.supabase.co',NEXT_PUBLIC_SUPABASE_URL:'https://isolated.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture',NEXT_PUBLIC_SITE_URL:'https://isolated.test'});try{return await work();}finally{for(const key of Object.keys(process.env))if(!(key in previous))delete process.env[key];Object.assign(process.env,previous);}}
test('unpriced fans, unconfirmed/suspended accounts and pending deletions cannot start Stripe billing',()=>configured(async()=>{
 for(const[options,status]of[[{role:'fan'},403],[{unconfirmed:true},403],[{moderation:'suspended'},403],[{deletion:{status:'pending'}},409],[{lookupError:'account_deletion_requests'},503],[{anonymous:true},401]]){const f=fixture(options);assert.equal((await f.post()).status,status);assert.equal(f.counts().checkouts,0);assert.equal(f.counts().stripeReads,0);}
}));
test('active or unverifiable Apple billing blocks Stripe before price or checkout calls',()=>configured(async()=>{
 for(const[options,status]of[[{apple:true},409],[{appleUnavailable:true},503]]){const f=fixture(options);assert.equal((await f.post()).status,status);assert.deepEqual(f.counts(),{stripeReads:0,checkouts:0,appleChecks:1});}
}));
test('coach/manager Premium-only purchase rules retain eligible paid checkout and verified owner attribution',()=>configured(async()=>{
 for(const role of['coach','manager']){const denied=fixture({role});assert.equal((await denied.post()).status,403);assert.equal(denied.counts().stripeReads,0);const allowed=fixture({role,premium:true});assert.equal((await allowed.post()).status,200);assert.equal(allowed.counts().checkouts,1);assert.equal(allowed.calls[0].client_reference_id,owner);assert.equal(allowed.calls[0].subscription_data.metadata.plan,'premium');}
 const player=fixture();assert.equal((await player.post()).status,200);assert.equal(player.calls[0].metadata.user_id,owner);
}));
test('an active raw Stripe/manual membership is not silently repurchased',()=>configured(async()=>{
 for(const subscription of[{plan:'pro',status:'active',stripe_subscription_id:'sub_fixture'},{plan:'pro',status:'active',stripe_subscription_id:null}]){const f=fixture({subscription});assert.equal((await f.post()).status,409);assert.equal(f.counts().checkouts,0);}
}));

test('approved six-term checkout catalog is enforced and stale amounts cannot start billing',()=>configured(async()=>{
 for(const [tier,term,cents,oldCents] of [['pro','month',499,499],['pro','6_month',2695,2545],['pro','year',5090,5389],['premium','month',999,999],['premium','6_month',5395,5095],['premium','year',10190,10789]]){
  const price={id:'price_fixture',currency:'usd',unit_amount:cents,type:'recurring',recurring:{interval:term==='year'?'year':'month',interval_count:term==='6_month'?6:1}};
  const options={premium:tier==='premium',interval:term,price,expectedLookup:`hoopcheck_${tier}_${term==='month'?'monthly':term}_${cents}_2026`};
  const allowed=fixture(options);assert.equal((await allowed.post()).status,200);assert.equal(allowed.calls[0].line_items[0].price,price.id);assert.equal(allowed.calls[0].subscription_data.trial_period_days,undefined);
  if(oldCents!==cents){const stale=fixture({...options,price:{...price,unit_amount:oldCents}});assert.equal((await stale.post()).status,503);assert.equal(stale.counts().checkouts,0);}
 }
}));


test('matching production configuration does not add a trial while runtime acceptance is held',()=>configured(async()=>{
 // These are synthetic inputs: all Supabase and Stripe calls below go to fixture objects.
 Object.assign(process.env,{
  VERCEL_ENV:'production',STRIPE_SECRET_KEY:'sk_live_fixture',STRIPE_CHECKOUT_MODE:'live',
  HOOPCHECK_SEVEN_DAY_TRIAL_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://ucbdceaieyenljcwlhnj.supabase.co',
 });
 assert.equal(trialRollout.matchesProductionSevenDayTrialConfiguration({
  vercelEnvironment:'production',featureEnabled:'true',siteUrl:'https://hoopcheck.online',
  supabaseUrl:process.env.NEXT_PUBLIC_SUPABASE_URL,stripeCheckoutMode:'live',checkoutEnabled:true,stripeKeyMatches:true,
 }),true);
 const f=fixture();
 assert.equal((await f.post()).status,200);
 assert.equal(f.counts().checkouts,1);
 assert.equal(f.calls[0].subscription_data.trial_period_days,undefined);
 assert.equal(f.calls[0].metadata.stripe_trial_reserved,undefined);
}));

const sandboxAlias='hoopcheck-stripe-sandbox-git-fix-website-membe-b926cc-hoopcheck.vercel.app';
const sandboxOrigin='https://'+sandboxAlias;
const sandboxSupabase='https://vcprqpjkyubzzcjatdpx.supabase.co';
const sandboxConfigured=work=>configured(async()=>{
 Object.assign(process.env,{
  VERCEL_PROJECT_ID:'prj_TalEGlZgWszUAeot43ivOICtkbAZ',
  VERCEL_GIT_COMMIT_REF:'fix/website-membership-layout-20261121',
  VERCEL_BRANCH_URL:sandboxAlias,
  NEXT_PUBLIC_SITE_URL:sandboxOrigin,
  NEXT_PUBLIC_SUPABASE_URL:sandboxSupabase,
  HOOPCHECK_STRIPE_TEST_SUPABASE_URL:sandboxSupabase,
  STRIPE_WEBHOOK_SECRET:'whsec_fixture_never_sent',
  HOOPCHECK_STRIPE_SANDBOX_TRIAL_ENABLED:'true',
  HOOPCHECK_STRIPE_SANDBOX_TRIAL_TESTER_ID:owner,
 });
 await work();
});
test('exact sandbox tester gets seven days only after history, atomic reserve and bind',()=>sandboxConfigured(async()=>{
 const f=fixture({requestOrigin:sandboxOrigin});
 assert.equal((await f.post()).status,200);
 assert.deepEqual(f.operations,['history','reserve_stripe_trial','create','bind_stripe_trial_session']);
 assert.equal(f.calls[0].subscription_data.trial_period_days,7);
 assert.equal(f.calls[0].metadata.stripe_trial_reserved,'true');
 assert.equal(f.calls[0].allow_promotion_codes,false);
 assert.deepEqual(f.calls[0].automatic_tax,{enabled:true});
}));
test('sandbox misrouting, non-test Price, tester mismatch and known history never reserve a trial',()=>sandboxConfigured(async()=>{
 for(const f of [fixture(),fixture({requestOrigin:sandboxOrigin,livePrice:true}),fixture({requestOrigin:sandboxOrigin,hasHistory:true})]){
  assert.equal((await f.post()).status,200);
  assert.ok(!f.operations.includes('reserve_stripe_trial'));
  assert.equal(f.calls[0].subscription_data.trial_period_days,undefined);
 }
 process.env.HOOPCHECK_STRIPE_SANDBOX_TRIAL_TESTER_ID='22222222-2222-4222-8222-222222222222';
 const f=fixture({requestOrigin:sandboxOrigin});
 assert.equal((await f.post()).status,200);
 assert.deepEqual(f.operations,['create']);
 assert.equal(f.calls[0].subscription_data.trial_period_days,undefined);
}));
test('sandbox unbound trial session expires and never discloses its checkout URL',()=>sandboxConfigured(async()=>{
 const f=fixture({requestOrigin:sandboxOrigin,bindTrial:false});
 const response=await f.post();
 assert.equal(response.status,503);
 assert.equal((await response.json()).url,undefined);
 assert.deepEqual(f.operations,['history','reserve_stripe_trial','create','bind_stripe_trial_session','expire']);
}));


test('active or unverifiable Play billing blocks Stripe before provider calls',()=>configured(async()=>{
 for(const [options,status] of [[{play:true},409],[{playUnavailable:true},503]]){const f=fixture(options);assert.equal((await f.post()).status,status);assert.deepEqual(f.counts(),{stripeReads:0,checkouts:0,appleChecks:0});}
}));

test('default-dark all-checkout tracking preserves the existing non-trial route',()=>configured(async()=>{
 const f=fixture();assert.equal((await f.post()).status,200);assert.deepEqual(f.operations,['create']);assert.equal(f.calls[0].metadata.hoopcheck_checkout_attempt_id,undefined);
}));
test('accepted all-checkout path binds a durable attempt before returning the exact session',()=>configured(async()=>{
 process.env.HOOPCHECK_STRIPE_CHECKOUT_DELETION_FENCE_ENABLED='true';
 const refused=fixture({admitCheckout:false});assert.equal((await refused.post()).status,503);assert.equal(refused.counts().checkouts,0);
 const accepted=fixture();assert.equal((await accepted.post()).status,200);
 assert.deepEqual(accepted.operations,['deletion_admit_stripe_checkout_attempt','create','deletion_bind_stripe_checkout_attempt']);
 assert.equal(accepted.calls[0].metadata.hoopcheck_checkout_attempt_id,checkoutAttempt);
 assert.equal(accepted.calls[0].subscription_data.metadata.hoopcheck_checkout_attempt_id,checkoutAttempt);
 for(const opts of [{bindCheckout:'bound-held'},{bindCheckout:'unknown'},{mismatchCheckout:true},{providerError:true}]){
  const held=fixture(opts),res=await held.post();assert.ok([500,503].includes(res.status));assert.equal((await res.json()).url,undefined);
  assert.equal(held.operations[0],'deletion_admit_stripe_checkout_attempt');assert.equal(held.counts().checkouts,1);
 }
}));
